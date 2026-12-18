import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditLogService } from '../audit-log/audit-log.service';
import { diffFields } from '../audit-log/redact';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserQueryDto } from './dto/user-query.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '@/prisma/prisma.service';
import { customerSearchTokens } from '../customer/customer-search';

type Tx = Prisma.TransactionClient;

/** Fields safe to put in an audit entry for a user (never the password hash). */
const auditView = (u: { email: string; name: string | null; role: string; isActive: boolean }) => ({
  email: u.email,
  name: u.name,
  role: u.role,
  isActive: u.isActive
});

@Injectable()
export class UserService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditLogService
  ) { }

  //  QUERY LIST
  async findAll(query: UserQueryDto) {
    const page = Math.max(Number(query.page) || 1, 1);
    const limit = Math.min(Math.max(Number(query.limit) || 20, 1), 100);
    const skip = (page - 1) * limit;

    const where: any = {};

    if (query.role) where.role = query.role;
    if (query.isActive !== undefined) where.isActive = query.isActive === 'true';

    if (query.search) {
      where.OR = [
        { email: { contains: query.search, mode: 'insensitive' } },
        { name: { contains: query.search, mode: 'insensitive' } }
      ];
    }

    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' }
      }),
      this.prisma.user.count({ where })
    ]);

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    };
  }

  //  FIND ONE
  async findOne(id: string) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async findByEmail(email: string) {
    return this.prisma.user.findUnique({ where: { email } });
  }

  /**
   * Keeps the profile records in line with the role:
   * - EMPLOYEE needs an ACTIVE Employee profile to log in: an existing one is re-activated, otherwise
   *   one is created (without branch; the admin assigns it on the Employees screen);
   * - leaving EMPLOYEE locks the profile (INACTIVE) so the old staff rights cannot come back;
   * - CUSTOMER gets a Customer profile if it has none (bookings need one). A customer profile is
   *   never removed when the role changes: it carries the booking history.
   */
  private async syncProfiles(
    tx: Tx,
    user: { id: string; email: string; name: string | null },
    from: string | null,
    to: string,
    phone?: string
  ) {
    if (to === 'EMPLOYEE') {
      const emp = await tx.employee.findUnique({ where: { userId: user.id }, select: { id: true, status: true } });
      if (emp) {
        if (emp.status !== 'ACTIVE') await tx.employee.update({ where: { id: emp.id }, data: { status: 'ACTIVE' } });
      } else {
        await tx.employee.create({
          data: { userId: user.id, fullName: user.name || user.email.split('@')[0], email: user.email, status: 'ACTIVE' }
        });
      }
    } else if (from === 'EMPLOYEE') {
      await tx.employee.updateMany({ where: { userId: user.id }, data: { status: 'INACTIVE' } });
    }

    if (to === 'CUSTOMER') {
      const existing = await tx.customer.findFirst({ where: { userId: user.id }, select: { id: true } });
      if (!existing) {
        const fullName = user.name || user.email.split('@')[0];
        await tx.customer.create({
          data: {
            userId: user.id,
            fullName,
            email: user.email,
            phone: phone ?? '',
            searchTokens: customerSearchTokens({ fullName, phone, email: user.email })
          }
        });
      }
    }
  }

  //  CREATE
  async create(dto: CreateUserDto, actorId?: string) {
    const exists = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (exists) throw new BadRequestException('Email already exists');

    const hashed = await bcrypt.hash(dto.password, 10);
    const role = dto.role ?? 'CUSTOMER';

    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email: dto.email,
          password: hashed,
          name: dto.name ?? dto.email.split('@')[0],
          role,
          ...(dto.isActive !== undefined && { isActive: dto.isActive })
        }
      });
      await this.syncProfiles(tx, created, null, role, dto.phone);
      return created;
    });

    await this.audit.log(actorId || null, 'CREATE', 'User', user.id, auditView(user));

    return user;
  }

  //  UPDATE
  async update(id: string, dto: UpdateUserDto, actorId?: string) {
    const before = await this.findOne(id);

    if (dto.email && dto.email !== before.email) {
      const exists = await this.prisma.user.findUnique({ where: { email: dto.email } });
      if (exists) throw new BadRequestException('Email already exists');
    }
    if (id === actorId) {
      if (dto.role && dto.role !== before.role) throw new ForbiddenException('Cannot change your own role');
      if (dto.isActive === false) throw new ForbiddenException('Cannot deactivate your own account');
    }

    const data: Prisma.UserUpdateInput = {};
    if (dto.email !== undefined) data.email = dto.email;
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.role !== undefined) data.role = dto.role;
    if (dto.isActive !== undefined) data.isActive = dto.isActive;
    if (dto.password) data.password = await bcrypt.hash(dto.password, 10);

    const user = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({ where: { id }, data });
      if (dto.role && dto.role !== before.role) await this.syncProfiles(tx, updated, before.role, dto.role);
      return updated;
    });

    // Only what changed, and the password only as "changed" (the old log kept both hashes).
    await this.audit.log(actorId || null, 'UPDATE', 'User', id, { changes: diffFields(before, user) });

    return user;
  }

  //  CHANGE PASSWORD
  async changePassword(id: string, body: ChangePasswordDto, actorId: string) {
    const user = await this.findOne(id);

    const match = await bcrypt.compare(body.oldPassword, user.password);
    if (!match) throw new BadRequestException('Old password incorrect');

    const hashed = await bcrypt.hash(body.newPassword, 10);

    await this.prisma.user.update({
      where: { id },
      data: { password: hashed }
    });

    await this.audit.log(actorId, 'CHANGE_PASSWORD', 'User', id);

    return { message: 'Password changed successfully' };
  }

  //  RESET PASSWORD (ADMIN)
  async resetPassword(id: string, body: ResetPasswordDto, actorId: string) {
    await this.findOne(id);
    const hashed = await bcrypt.hash(body.newPassword, 10);

    const updated = await this.prisma.user.update({
      where: { id },
      data: { password: hashed }
    });

    await this.audit.log(actorId, 'RESET_PASSWORD', 'User', id);

    return updated;
  }

  //  UPDATE ROLE (ADMIN)
  async updateRole(id: string, body: UpdateRoleDto, actorId: string) {
    const user = await this.findOne(id);

    if (id === actorId) {
      throw new ForbiddenException('Cannot change your own role');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.update({ where: { id }, data: { role: body.role } });
      if (body.role !== user.role) await this.syncProfiles(tx, u, user.role, body.role);
      return u;
    });

    await this.audit.log(actorId, 'UPDATE_ROLE', 'User', id, {
      from: user.role,
      to: body.role
    });

    return updated;
  }

  //  LAST LOGIN (AUTH CALL)
  async updateLastLogin(id: string) {
    return this.prisma.user.update({
      where: { id },
      data: { lastLogin: new Date() }
    });
  }

  //  SOFT DELETE
  async softDelete(id: string, actorId: string) {
    if (id === actorId) throw new ForbiddenException('Cannot deactivate your own account');
    await this.audit.log(actorId, 'SOFT_DELETE', 'User', id);

    return this.prisma.user.update({
      where: { id },
      data: { isActive: false }
    });
  }

  //  HARD DELETE + CASCADE
  async hardDelete(id: string, actorId: string) {
    if (id === actorId) throw new ForbiddenException('Cannot delete your own account');
    await this.audit.log(actorId, 'HARD_DELETE', 'User', id);

    await this.prisma.customer.deleteMany({ where: { userId: id } });
    await this.prisma.employee.deleteMany({ where: { userId: id } });
    await this.prisma.passwordResetToken.deleteMany({ where: { userId: id } });
    await this.prisma.notification.deleteMany({ where: { userId: id } });

    return this.prisma.user.delete({ where: { id } });
  }
}
