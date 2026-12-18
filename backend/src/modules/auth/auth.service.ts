import { jwtSecret } from '@/common/auth/jwt-secret';
import {
  BadRequestException,
  Injectable,
  UnauthorizedException
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { UserService } from '../user/user.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { EmailService } from '../email/email.service';
import { LoginDto } from './dto/login.dto';
import { RegisterCustomerDto, RegisterDto } from './dto/register.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { passwordVersion } from './auth-user';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '@/prisma/prisma.service';
import { CreateEmployeeDto } from '../employee/dto/create-employee.dto';
import { customerSearchTokens } from '../customer/customer-search';

const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;
const RESET_REQUEST_INTERVAL_MS = 60 * 1000;

/** Only the SHA-256 of a reset token is stored, so a DB leak does not give working links. */
export const hashResetToken = (token: string) => createHash('sha256').update(String(token)).digest('hex');

const frontendUrl = () => (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/+$/, '');

@Injectable()
export class AuthService {
  constructor(
    private jwtService: JwtService,
    private userService: UserService,
    private audit: AuditLogService,
    private prisma: PrismaService,
    private emailService: EmailService
  ) { }

  async validateUser(email: string, pass: string) {
    const user = await this.userService.findByEmail(email);
    if (!user) return null;

    const match = await bcrypt.compare(pass, user.password);
    if (!match) return null;

    if (!user.isActive) {
      throw new UnauthorizedException('User is deactivated');
    }

    if (user.role === 'EMPLOYEE') {
      const active = await this.prisma.employee.count({ where: { userId: user.id, status: 'ACTIVE' } });
      if (!active) throw new UnauthorizedException('Tài khoản nhân viên đã ngừng hoạt động');
    }

    return user;
  }

  async login(dto: LoginDto) {
    const user = await this.validateUser(dto.email, dto.password);
    if (!user) {
      await this.audit.log(null, 'LOGIN_FAILED', 'Auth', undefined, {
        email: dto.email
      });
      throw new UnauthorizedException('Invalid credentials');
    }

    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      // Tokens issued before a password change stop working (checked in resolveAuthUser).
      pv: passwordVersion(user.password)
    };

    const accessToken = await this.jwtService.signAsync(payload, {
      secret: jwtSecret(),
      expiresIn: process.env.JWT_EXPIRES_IN || '1d'
    });

    await this.userService.updateLastLogin(user.id);
    await this.audit.log(user.id, 'LOGIN', 'Auth');

    return {
      accessToken,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role
      }
    };
  }

  async register(dto: RegisterCustomerDto) {
    const exists = await this.userService.findByEmail(dto.email);
    if (exists) throw new BadRequestException('Email already exists');

    const fullName = (dto.fullName ?? dto.name ?? '').trim();
    const hashed = await bcrypt.hash(dto.password, 10);
    // User and customer are created together so a failure cannot leave a user without a profile.
    // Role CUSTOMER, like the seed, UserService.create and the chat (the old 'USER' hid the chat widget).
    const { user, customer } = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { email: dto.email, password: hashed, name: fullName || dto.email.split('@')[0], role: 'CUSTOMER' }
      });
      const customer = await tx.customer.create({
        data: {
          userId: user.id,
          fullName,
          email: dto.email,
          phone: dto.phone,
          address: dto.address,
          searchTokens: customerSearchTokens({ fullName, phone: dto.phone, email: dto.email })
        }
      });
      return { user, customer };
    });

    // Ghi Audit Log
    await this.audit.log(user.id, 'REGISTER', 'Auth', user.id, {
      customerId: customer.id
    });

    return {
      userId: user.id,
      customerId: customer.id,
      email: user.email,
      name: user.name
    };
  }

  /** Admin only (guarded in the controller). Uses the password given; the old fixed "123456" is gone. */
  async createEmployee(dto: RegisterDto, empDto: CreateEmployeeDto) {
    const exists = await this.userService.findByEmail(dto.email);
    if (exists) throw new BadRequestException("Email already exists");
    if (!dto.password || dto.password.length < 8) {
      throw new BadRequestException("Password must be at least 8 characters");
    }

    const user = await this.userService.create({
      email: dto.email,
      password: dto.password,
      name: dto.name,
      role: "EMPLOYEE",
    });

    // UserService.create already made an ACTIVE profile for the EMPLOYEE role; fill in the details.
    const profile = {
      fullName: dto.name || empDto.fullName || "",
      phone: empDto.phone,
      email: dto.email,
      nationalId: empDto.nationalId,
      department: empDto.department,
      position: empDto.position,
      salary: empDto.salary,
      status: empDto.status ?? "ACTIVE",
      hireDate: empDto.hireDate ? new Date(empDto.hireDate) : undefined,
      avatarUrl: empDto.avatarUrl,
      branchId: empDto.branchId,
    };
    const employee = await this.prisma.employee.upsert({
      where: { userId: user.id },
      update: profile,
      create: { userId: user.id, ...profile },
    });

    return {
      message: "Employee created successfully",
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
      employee,
    };
  }

  async me(user: any) {
    return this.userService.findOne(user.id);
  }

  /**
   * Step 1 of "forgot password". Always answers the same, whether or not the email exists.
   * For an active account: a random token is created, only its SHA-256 is stored in
   * PasswordResetToken (1 hour, single use; earlier tokens of the user are dropped) and the link is
   * emailed. One request per account per minute, so the endpoint cannot be used to flood a mailbox.
   */
  async forgotPassword(dto: ForgotPasswordDto) {
    const email = dto.email.trim().toLowerCase();
    const user = (await this.userService.findByEmail(dto.email)) ?? (email !== dto.email ? await this.userService.findByEmail(email) : null);

    if (user && user.isActive) {
      const recent = await this.prisma.passwordResetToken.findFirst({
        where: { userId: user.id, createdAt: { gt: new Date(Date.now() - RESET_REQUEST_INTERVAL_MS) } },
        select: { id: true }
      });
      if (!recent) {
        const token = randomBytes(32).toString('hex');
        await this.prisma.$transaction([
          this.prisma.passwordResetToken.deleteMany({ where: { userId: user.id } }),
          this.prisma.passwordResetToken.create({
            data: { userId: user.id, token: hashResetToken(token), expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS) }
          })
        ]);

        const link = `${frontendUrl()}/auth/reset-password?token=${token}`;
        // Not awaited: the answer time must not depend on the mail server (or reveal the account).
        void this.emailService.sendPasswordResetEmail(user.email, link).catch(() => undefined);
        await this.audit.log(user.id, 'FORGOT_PASSWORD_REQUEST', 'Auth', user.id, { email: user.email });
      }
    } else {
      await this.audit.log(null, 'FORGOT_PASSWORD_FAILED', 'Auth', undefined, { email: dto.email });
    }

    return {
      message: 'If an account with that email exists, a password reset link has been sent.',
      success: true
    };
  }

  /**
   * Step 2: sets the new password from a reset link. The token is consumed atomically (a second use,
   * or two parallel uses, fail), must not be expired, and every other reset token of the user is
   * dropped. Changing the password invalidates the access tokens issued before (see passwordVersion).
   */
  async resetPassword(dto: ResetPasswordDto) {
    const invalid = new BadRequestException('Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn');
    const hashed = hashResetToken(dto.token);
    const row = await this.prisma.passwordResetToken.findFirst({ where: { token: hashed } });
    if (!row) throw invalid;

    // Consume first: only one request can delete the row.
    const { count } = await this.prisma.passwordResetToken.deleteMany({ where: { id: row.id, token: hashed } });
    if (count !== 1 || row.expiresAt.getTime() <= Date.now()) throw invalid;

    const user = await this.prisma.user.findUnique({ where: { id: row.userId } });
    if (!user || !user.isActive) throw invalid;

    const password = await bcrypt.hash(dto.newPassword, 10);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: user.id }, data: { password } }),
      this.prisma.passwordResetToken.deleteMany({ where: { userId: user.id } })
    ]);
    await this.audit.log(user.id, 'RESET_PASSWORD', 'Auth', user.id);

    return { success: true, message: 'Đặt lại mật khẩu thành công, vui lòng đăng nhập lại' };
  }
}
