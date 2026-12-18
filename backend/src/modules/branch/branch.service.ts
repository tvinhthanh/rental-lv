import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { CreateBranchDto } from './dto/create-branch.dto';
import { UpdateBranchDto } from './dto/update-branch.dto';
import { BranchQueryDto } from './dto/branch-query.dto';
import { slugify } from "@/utils/slugify";
import { paginate } from "@/common/utils/pagination";

@Injectable()
export class BranchService {
    constructor(
        private prisma: PrismaService,
        private audit: AuditLogService
    ) { }

    async findAll(query: BranchQueryDto) {
        const { page, limit, skip } = paginate(query);

        const where: any = {};

        if (query.search) {
            where.OR = [
                { name: { contains: query.search, mode: 'insensitive' } },
                { code: { contains: query.search, mode: 'insensitive' } },
                { city: { contains: query.search, mode: 'insensitive' } },
                { country: { contains: query.search, mode: 'insensitive' } }
            ];
        }

        if (query.isActive !== undefined) {
            where.isActive = query.isActive === 'true';
        }

        // For MongoDB, use Promise.all instead of transaction for read operations
        const [items, total] = await Promise.all([
            this.prisma.branch.findMany({
                where,
                skip,
                take: limit,
                orderBy: { createdAt: 'desc' }
            }),
            this.prisma.branch.count({ where })
        ]);

        return {
            items,
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit)
        };
    }

    async findOne(id: string) {
        const branch = await this.prisma.branch.findUnique({
            where: { id },
            // Public route: vehicles only. Employees (ID numbers, salary) and bookings stay behind staff routes.
            include: {
                vehicles: true
            }
        });
        if (!branch) throw new NotFoundException('Branch not found');
        return branch;
    }


    async create(dto: CreateBranchDto, actorId?: string) {
        // 1. Auto slug nếu không gửi
        const slug = dto.slug ?? slugify(dto.name);

        // 2. Auto code HCM01, HCM02...
        let code = dto.code;
        if (!code) {
            const prefix = slug.substring(0, 3).toUpperCase(); // HCM, DAN, HAN
            const count = await this.prisma.branch.count({
                where: { slug: { startsWith: slug.substring(0, 3) } }
            });
            code = `${prefix}${String(count + 1).padStart(2, "0")}`;
        }

        // 3. Check trùng code hoặc slug
        const existedSlug = await this.prisma.branch.findUnique({ where: { slug } });
        if (existedSlug) throw new BadRequestException("Slug already exists");

        const existedCode = await this.prisma.branch.findUnique({ where: { code } });
        if (existedCode) throw new BadRequestException("Branch code already exists");

        const branch = await this.prisma.branch.create({
            data: {
                ...dto,
                slug,
                code
            }
        });

        await this.audit.log(actorId ?? null, "CREATE", "Branch", branch.id, branch);
        return branch;
    }


    async update(branchId: string, dto: UpdateBranchDto, actorId?: string) {
        const before = await this.findOne(branchId);

        const { branchId: _, createdAt, updatedAt, ...dataClean } = dto;

        if (dataClean.code && dataClean.code !== before.code) {
            const exists = await this.prisma.branch.findUnique({ where: { code: dataClean.code } });
            if (exists) throw new BadRequestException('Branch code already exists');
        }

        const branch = await this.prisma.branch.update({
            where: { id: branchId },
            data: dataClean
        });

        await this.audit.log(actorId ?? null, 'UPDATE', 'Branch', branchId, { before, after: branch });
        return branch;
    }

    async deactivate(branchId: string, actorId?: string) {
        const branch = await this.prisma.branch.update({
            where: { id: branchId },
            data: { isActive: false }
        });

        await this.audit.log(actorId ?? null, 'DEACTIVATE', 'Branch', branchId, branch);

        return branch;
    }

    /**
     * Hard delete only for a branch with no history. Vehicles and active staff must be moved first
     * (409 with the reason); a branch with past bookings / return reports is deactivated instead
     * (isActive=false), since deleting it would break or unlink those records.
     */
    async delete(branchId: string, actorId?: string) {
        const branch = await this.prisma.branch.findUnique({ where: { id: branchId }, select: { id: true, name: true, isActive: true } });
        if (!branch) throw new NotFoundException('Branch not found');

        const [vehicles, activeEmployees, activeBookings] = await Promise.all([
            this.prisma.vehicle.count({ where: { branchId } }),
            this.prisma.employee.count({ where: { branchId, status: 'ACTIVE' } }),
            this.prisma.booking.count({
                where: { OR: [{ branchId }, { returnBranchId: branchId }], status: { in: ['PENDING', 'CONFIRMED', 'CONTRACTED', 'ONGOING'] } },
            }),
        ]);
        if (vehicles || activeEmployees || activeBookings) {
            const reasons = [
                vehicles && `${vehicles} xe`,
                activeEmployees && `${activeEmployees} nhân viên đang làm việc`,
                activeBookings && `${activeBookings} đơn đặt xe đang hoạt động`,
            ].filter(Boolean).join(', ');
            throw new ConflictException(`Không thể xóa chi nhánh: còn ${reasons}. Hãy chuyển hoặc xử lý trước.`);
        }

        const [bookings, returnReports, employees] = await Promise.all([
            this.prisma.booking.count({ where: { OR: [{ branchId }, { returnBranchId: branchId }] } }),
            this.prisma.returnReport.count({ where: { returnBranchId: branchId } }),
            this.prisma.employee.count({ where: { branchId } }),
        ]);
        if (bookings || returnReports || employees) {
            const updated = await this.prisma.branch.update({ where: { id: branchId }, data: { isActive: false } });
            await this.audit.log(actorId ?? null, 'DEACTIVATE', 'Branch', branchId, { reason: 'delete-with-history', bookings, returnReports, employees });
            return {
                ...updated,
                deactivated: true,
                message: `Chi nhánh đã có lịch sử (${bookings} đơn, ${employees} hồ sơ nhân viên) nên không xóa hẳn được. Chi nhánh đã được chuyển sang ngừng hoạt động.`,
            };
        }

        await this.audit.log(actorId ?? null, 'DELETE', 'Branch', branchId, branch);
        return this.prisma.branch.delete({ where: { id: branchId } });
    }
}
