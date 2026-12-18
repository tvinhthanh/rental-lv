import { Injectable, NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { AuditLogService } from '../audit-log/audit-log.service';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { CustomerQueryDto } from './dto/customer-query.dto';
import { PrismaService } from '@/prisma/prisma.service';
import { Prisma } from '@prisma/client';
import { customerSearchFilter, customerSearchTokens } from './customer-search';

@Injectable()
export class CustomerService {
    constructor(
        private prisma: PrismaService,
        private audit: AuditLogService
    ) { }

    //  LIST + SEARCH + PAGINATION
    async findAll(query: CustomerQueryDto) {
        const page = Math.max(Number(query.page) || 1, 1);
        const limit = Math.min(Math.max(Number(query.limit) || 20, 1), 100);
        const skip = (page - 1) * limit;

        const filter = query.search ? customerSearchFilter(query.search) : null;
        if (query.search && !filter) return { items: [], page, total: 0, limit, totalPages: 0 };

        if (!filter) {
            const [items, total] = await Promise.all([
                this.prisma.customer.findMany({ skip, take: limit, orderBy: { createdAt: 'desc' } }),
                // Unfiltered: MongoDB's count command reads collection metadata instead of scanning.
                this.prisma.$runCommandRaw({ count: 'Customer' }).then((r: any) => Number(r.n ?? 0)),
            ]);
            return { items, page, total, limit, totalPages: Math.ceil(total / limit) };
        }

        // Page and count as two queries. One $facet made MongoDB load and sort every match before
        // taking 20: "nguyen" matches ~38% of customers (78k of 200k), which took 1.8 s. Split, the
        // page query lets the planner walk the createdAt index and stop after `limit` rows (2 ms),
        // and the count only touches index keys (~50 ms).
        const match = { $match: filter as Prisma.InputJsonObject };
        const [idRows, countRows] = (await Promise.all([
            this.prisma.customer.aggregateRaw({
                pipeline: [match, { $sort: { createdAt: -1 } }, { $skip: skip }, { $limit: limit }, { $project: { _id: 1 } }],
            }),
            this.prisma.customer.aggregateRaw({ pipeline: [match, { $count: 'n' }] }),
        ])) as unknown as [{ _id: { $oid: string } }[], { n: number }[]];
        const ids = idRows.map((d) => d._id.$oid);
        const total = countRows[0]?.n ?? 0;
        const rows = ids.length ? await this.prisma.customer.findMany({ where: { id: { in: ids } } }) : [];
        const byId = new Map(rows.map((r) => [r.id, r]));
        const items = ids.map((id) => byId.get(id)).filter(Boolean);
        return { items, page, total, limit, totalPages: Math.ceil(total / limit) };
    }

    /**
     * Customers who booked at a branch (pick-up or return), most recent first, with their booking
     * count, spend and last booking there. Grouped in the database: the employee page used to fetch
     * the branch's bookings and group them in the browser, which missed everyone past the first page.
     */
    async findByBranch(branchId: string, query: { page?: string; limit?: string } = {}) {
        if (!/^[a-f\d]{24}$/i.test(branchId)) throw new BadRequestException('Invalid branch id');
        const page = Math.max(Number(query.page) || 1, 1);
        const limit = Math.min(Math.max(Number(query.limit) || 50, 1), 100);
        const branch = { $oid: branchId };

        const [res] = (await this.prisma.booking.aggregateRaw({
            pipeline: [
                { $match: { $or: [{ branchId: branch }, { returnBranchId: branch }] } },
                {
                    $group: {
                        _id: '$customerId',
                        bookingCount: { $sum: 1 },
                        totalSpent: { $sum: '$totalAmount' },
                        lastBookingDate: { $max: '$createdAt' },
                    },
                },
                { $sort: { lastBookingDate: -1 } },
                { $facet: { rows: [{ $skip: (page - 1) * limit }, { $limit: limit }], total: [{ $count: 'n' }] } },
            ],
        })) as unknown as {
            rows: { _id: { $oid: string }; bookingCount: number; totalSpent: number; lastBookingDate: { $date: string } }[];
            total: { n: number }[];
        }[];

        const rows = res?.rows ?? [];
        const total = res?.total[0]?.n ?? 0;
        const customers = rows.length
            ? await this.prisma.customer.findMany({ where: { id: { in: rows.map((r) => r._id.$oid) } } })
            : [];
        const byId = new Map(customers.map((c) => [c.id, c]));
        const items = rows
            .filter((r) => byId.has(r._id.$oid))
            .map((r) => ({
                ...byId.get(r._id.$oid)!,
                bookingCount: r.bookingCount,
                totalSpent: r.totalSpent,
                lastBookingDate: r.lastBookingDate.$date,
            }));
        return { items, total, page, limit, totalPages: Math.ceil(total / limit) };
    }

    //  FIND ONE
    async findOne(id: string) {
        const customer = await this.prisma.customer.findUnique({
            where: { id },
            include: {
                bookings: true,
                reviews: true,
                invoices: true
            }
        });

        if (!customer) throw new NotFoundException('Customer not found');

        return customer;
    }

    //  CREATE
    async create(dto: CreateCustomerDto, actorId?: string) {
        if (dto.userId) {
            const exists = await this.prisma.customer.findFirst({
                where: { userId: dto.userId }
            });
            if (exists) throw new BadRequestException('User already linked to another customer');
        }

        const customer = await this.prisma.customer.create({
            data: {
                ...dto,
                driverLicenseExpiry: dto.driverLicenseExpiry ? new Date(dto.driverLicenseExpiry) : undefined,
                searchTokens: customerSearchTokens(dto),
            }
        });

        await this.audit.log(actorId, 'CREATE', 'Customer', customer.id, customer);

        return customer;
    }

    //  UPDATE
    async update(id: string, dto: UpdateCustomerDto, actorId?: string) {
        const before = await this.findOne(id);

        const updateData: any = {
            ...dto,
            driverLicenseExpiry: dto.driverLicenseExpiry ? new Date(dto.driverLicenseExpiry) : undefined,
            dateOfBirth: dto.dateOfBirth ? new Date(dto.dateOfBirth) : undefined
        };

        // not allow update userId via DTO
        delete updateData.userId;

        if (dto.fullName !== undefined || dto.phone !== undefined || dto.email !== undefined) {
            updateData.searchTokens = customerSearchTokens({
                fullName: dto.fullName ?? before.fullName,
                phone: dto.phone ?? before.phone,
                email: dto.email ?? before.email,
            });
        }

        const updated = await this.prisma.customer.update({
            where: { id },
            data: updateData
        });

        await this.audit.log(actorId ?? null, 'UPDATE', 'Customer', id, {
            before,
            after: updated
        });

        return updated;
    }

    //  DELETE
    /**
     * Only a customer with no history can be deleted. Bookings, invoices, deposits, reviews,
     * loyalty and membership records point at the customer (required relation), so deleting would
     * fail (it used to surface as a 500) or orphan accounting records: refuse with 409 and the reason.
     */
    async delete(id: string, actorId?: string) {
        const customer = await this.prisma.customer.findUnique({ where: { id }, select: { id: true } });
        if (!customer) throw new NotFoundException('Customer not found');

        const [bookings, invoices, deposits, reviews, loyalty, memberships] = await Promise.all([
            this.prisma.booking.count({ where: { customerId: id } }),
            this.prisma.invoice.count({ where: { customerId: id } }),
            this.prisma.deposit.count({ where: { customerId: id } }),
            this.prisma.review.count({ where: { customerId: id } }),
            this.prisma.loyaltyTransaction.count({ where: { customerId: id } }),
            this.prisma.membershipOrder.count({ where: { customerId: id } }),
        ]);
        const reasons = [
            bookings && `${bookings} đơn đặt xe`,
            invoices && `${invoices} hóa đơn`,
            deposits && `${deposits} khoản cọc`,
            reviews && `${reviews} đánh giá`,
            loyalty && `${loyalty} giao dịch điểm`,
            memberships && `${memberships} đơn hội viên`,
        ].filter(Boolean);
        if (reasons.length) {
            throw new ConflictException(`Không thể xóa khách hàng đã có lịch sử (${reasons.join(', ')}). Dữ liệu này cần được giữ lại.`);
        }

        await this.audit.log(actorId ?? null, 'DELETE', 'Customer', id);
        // Leads that mention the customer are unlinked by Prisma (optional relation).
        return this.prisma.customer.delete({ where: { id } });
    }

    async getByUserId(userId: string) {
        return this.prisma.customer.findFirst({ where: { userId } });
    }

    //  UPGRADE MEMBERSHIP
}
