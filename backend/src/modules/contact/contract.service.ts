import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '@/prisma/prisma.service';
import { CloudinaryService } from '@/cloudinary/cloudinary.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { CreateContractDto } from './dto/create-contract.dto';
import { UpdateContractDto } from './dto/update-contract.dto';
import { SignContractDto } from './dto/sign-contract.dto';
import { ListContractsQuery } from './dto/list-contracts.query';
import { CompanyInfo, DEFAULT_CONTRACT_TERMS, renderContractPdf } from './contract-pdf';

type Tx = Prisma.TransactionClient;

export const CONTRACT_STATUSES = ['DRAFT', 'SIGNED', 'COMPLETED', 'CANCELLED'] as const;

/** SystemConfig keys an admin fills in (Cài đặt › Hợp đồng) to print Party A on every contract. */
export const CONTRACT_SETTING_KEYS = [
    'companyName', 'companyAddress', 'companyPhone', 'companyEmail', 'companyTaxCode',
    'companyRepresentative', 'companyRepresentativeTitle', 'contractTerms', 'contractDepositPercent', 'siteName',
] as const;

const DETAIL_INCLUDE = {
    booking: {
        include: {
            customer: true,
            vehicle: { include: { brand: true } },
            branch: true,
            returnBranch: true,
            deposit: { select: { id: true, status: true, totalAmount: true } },
            handover: { select: { id: true, createdAt: true } },
            returnReport: { select: { id: true, createdAt: true } },
        },
    },
} satisfies Prisma.ContractInclude;

const LIST_INCLUDE = {
    booking: {
        select: {
            id: true, bookingCode: true, status: true, pickupDate: true, returnDate: true, branchId: true,
            customer: { select: { id: true, fullName: true, phone: true } },
            vehicle: { select: { id: true, name: true, licensePlate: true } },
            branch: { select: { id: true, name: true } },
        },
    },
} satisfies Prisma.ContractInclude;

@Injectable()
export class ContractService {
    private readonly logger = new Logger(ContractService.name);

    constructor(
        private prisma: PrismaService,
        private audit: AuditLogService,
        private cloudinary: CloudinaryService,
    ) { }

    /** HD-20270310-4F2A: date it was drawn up + random suffix (the unique index catches a rare clash). */
    generateContractNo(now = new Date()) {
        const d = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' })
            .format(now).replace(/-/g, '');
        return `HD-${d}-${randomBytes(2).toString('hex').toUpperCase()}`;
    }

    // ------------------------------------------------------------------ settings

    private async settings(): Promise<Record<string, string>> {
        const rows = await this.prisma.systemConfig.findMany({ where: { key: { in: [...CONTRACT_SETTING_KEYS] } } });
        const out: Record<string, string> = {};
        for (const r of rows) {
            let v: unknown = r.value;
            try { v = JSON.parse(r.value); } catch { /* plain string */ }
            if (v !== null && v !== undefined && String(v).trim() !== '') out[r.key] = String(v);
        }
        return out;
    }

    private companyInfo(s: Record<string, string>): CompanyInfo {
        return {
            name: s.companyName || s.siteName || 'Rental',
            address: s.companyAddress,
            phone: s.companyPhone,
            email: s.companyEmail,
            taxCode: s.companyTaxCode,
            representative: s.companyRepresentative,
            representativeTitle: s.companyRepresentativeTitle,
        };
    }

    /** What the create form starts from: the terms and the suggested deposit share. */
    async defaults() {
        const s = await this.settings();
        const pct = Number(s.contractDepositPercent);
        return {
            terms: s.contractTerms || DEFAULT_CONTRACT_TERMS,
            depositPercent: Number.isFinite(pct) && pct >= 0 && pct <= 100 ? pct : 30,
            company: this.companyInfo(s),
        };
    }

    // ------------------------------------------------------------------ reads

    async findOne(id: string) {
        const c = await this.prisma.contract.findUnique({ where: { id }, include: DETAIL_INCLUDE });
        if (!c) throw new NotFoundException('Contract not found');
        return c;
    }

    async findByBooking(bookingId: string) {
        return this.prisma.contract.findUnique({ where: { bookingId }, include: DETAIL_INCLUDE });
    }

    /** Paged list with status / branch / text filters, plus a count per status for the tabs. */
    async findAll(q: ListContractsQuery) {
        const page = Math.max(1, q.page ?? 1);
        const limit = Math.min(100, Math.max(1, q.limit ?? 20));

        // Prisma on MongoDB fails on relation filters two levels deep (contract → booking → customer)
        // when a reference is missing, so the matching bookings are looked up first.
        const and: Prisma.ContractWhereInput[] = [];
        const search = q.search?.trim();
        if (q.branchId || search) {
            const bookingWhere: Prisma.BookingWhereInput = {};
            if (q.branchId) bookingWhere.branchId = q.branchId;
            if (search) {
                const text = { contains: search, mode: 'insensitive' as const };
                const [customers, vehicles] = await Promise.all([
                    this.prisma.customer.findMany({ where: { OR: [{ fullName: text }, { phone: { contains: search } }] }, select: { id: true }, take: 200 }),
                    this.prisma.vehicle.findMany({ where: { OR: [{ licensePlate: text }, { name: text }] }, select: { id: true }, take: 200 }),
                ]);
                bookingWhere.OR = [
                    { bookingCode: text },
                    { customerId: { in: customers.map((c) => c.id) } },
                    { vehicleId: { in: vehicles.map((v) => v.id) } },
                ];
            }
            const bookings = await this.prisma.booking.findMany({ where: { ...bookingWhere }, select: { id: true }, take: 5000 });
            const bookingIds = { in: bookings.map((b) => b.id) };
            if (search && q.branchId) {
                // contract no. matches still have to be in the branch
                const inBranch = await this.prisma.booking.findMany({ where: { branchId: q.branchId }, select: { id: true }, take: 5000 });
                and.push({ bookingId: { in: inBranch.map((b) => b.id) } });
                and.push({ OR: [{ contractNo: { contains: search, mode: 'insensitive' } }, { bookingId: bookingIds }] });
            } else if (search) {
                and.push({ OR: [{ contractNo: { contains: search, mode: 'insensitive' } }, { bookingId: bookingIds }] });
            } else {
                and.push({ bookingId: bookingIds });
            }
        }
        const base: Prisma.ContractWhereInput = and.length ? { AND: and } : {};
        const where: Prisma.ContractWhereInput = q.status ? { ...base, status: q.status } : base;

        const [items, total, perStatus] = await Promise.all([
            this.prisma.contract.findMany({ where, include: LIST_INCLUDE, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
            this.prisma.contract.count({ where }),
            Promise.all(CONTRACT_STATUSES.map((s) => this.prisma.contract.count({ where: { ...base, status: s } }))),
        ]);
        const counts = Object.fromEntries(CONTRACT_STATUSES.map((s, i) => [s, perStatus[i]]));
        return { items, total, page, limit, counts };
    }

    async findByBranch(branchId: string, q: ListContractsQuery = {}) {
        return this.findAll({ ...q, branchId });
    }

    // ------------------------------------------------------------------ create / edit

    async create(dto: CreateContractDto, actor?: { id?: string; name?: string }) {
        const booking = await this.prisma.booking.findUnique({ where: { id: dto.bookingId }, include: { customer: true } });
        if (!booking) throw new NotFoundException('Booking not found');
        if (!['PENDING', 'CONFIRMED'].includes(booking.status)) {
            throw new BadRequestException(`Cannot create a contract for a booking that is ${booking.status}`);
        }
        if (!booking.customer?.fullName || !booking.customer?.phone) {
            throw new BadRequestException('Khách hàng chưa có họ tên hoặc số điện thoại, cập nhật hồ sơ trước khi lập hợp đồng');
        }

        const defaults = await this.defaults();
        const deposit = dto.depositAmount ?? Math.round((booking.totalAmount * defaults.depositPercent) / 100 / 1000) * 1000;
        this.assertDeposit(deposit, booking.totalAmount);

        // Booking → CONTRACTED and contract row together. The conditional update stops a contract for a
        // booking that was cancelled meanwhile; the unique bookingId stops duplicates.
        // Dates and amount always come from the booking: a contract that disagreed with its booking
        // was the source of billing mistakes.
        const contract = await this.prisma.$transaction(async (tx) => {
            const { count } = await tx.booking.updateMany({
                where: { id: booking.id, status: { in: ['PENDING', 'CONFIRMED'] } },
                data: { status: 'CONTRACTED' },
            });
            if (count !== 1) throw new BadRequestException('Booking status changed, reload and try again');
            return tx.contract.create({
                data: {
                    bookingId: booking.id,
                    contractNo: this.generateContractNo(),
                    startDate: booking.pickupDate,
                    endDate: booking.returnDate,
                    totalAmount: booking.totalAmount,
                    depositAmount: deposit,
                    terms: dto.terms?.trim() || defaults.terms,
                    notes: dto.notes?.trim() || null,
                    createdBy: actor?.name ?? null,
                    status: 'DRAFT',
                },
            });
        });

        await this.audit.log(actor?.id ?? null, 'CREATE', 'Contract', contract.id, contract);
        this.refreshPdfLater(contract.id);
        return this.findOne(contract.id);
    }

    /** Only a DRAFT can be edited, and only what the booking does not own (deposit, terms, notes). */
    async update(id: string, dto: UpdateContractDto, actorId?: string) {
        const before = await this.findOne(id);
        if (before.status !== 'DRAFT') {
            throw new BadRequestException('Hợp đồng đã ký không sửa được');
        }
        if (dto.depositAmount !== undefined) this.assertDeposit(dto.depositAmount, before.totalAmount ?? 0);

        await this.prisma.contract.update({
            where: { id },
            data: {
                depositAmount: dto.depositAmount,
                terms: dto.terms !== undefined ? dto.terms.trim() || null : undefined,
                notes: dto.notes !== undefined ? dto.notes.trim() || null : undefined,
            },
        });
        await this.audit.log(actorId ?? null, 'UPDATE', 'Contract', id, {
            before: { depositAmount: before.depositAmount, terms: before.terms, notes: before.notes },
            after: dto,
        });
        this.refreshPdfLater(id);
        return this.findOne(id);
    }

    private assertDeposit(deposit: number, total: number) {
        if (!Number.isFinite(deposit) || deposit < 0) throw new BadRequestException('Tiền đặt cọc không hợp lệ');
        if (deposit > total) throw new BadRequestException('Tiền đặt cọc không được lớn hơn tổng giá trị hợp đồng');
    }

    // ------------------------------------------------------------------ lifecycle

    /**
     * Both signatures (PNG data URLs drawn on the signing pad) are taken in one go: the contract
     * becomes SIGNED, gets a timestamp and a fresh PDF with the signatures printed in.
     */
    async sign(id: string, dto: SignContractDto, actorId?: string) {
        const contract = await this.findOne(id);
        if (contract.status !== 'DRAFT') throw new BadRequestException(`Hợp đồng đang ở trạng thái ${contract.status}, không ký được`);
        if (contract.booking.status !== 'CONTRACTED') {
            throw new BadRequestException(`Đơn đặt xe đang ở trạng thái ${contract.booking.status}, không ký được hợp đồng`);
        }

        const { count } = await this.prisma.contract.updateMany({
            where: { id, status: 'DRAFT' },
            data: {
                customerSignature: dto.customerSignature,
                employeeSignature: dto.employeeSignature,
                signedBy: dto.signedBy.trim(),
                signedAt: new Date(),
                status: 'SIGNED',
            },
        });
        if (count !== 1) throw new BadRequestException('Hợp đồng vừa được thay đổi, tải lại trang rồi thử lại');

        await this.audit.log(actorId ?? null, 'SIGN', 'Contract', id, { signedBy: dto.signedBy });
        this.refreshPdfLater(id);
        return this.findOne(id);
    }

    /**
     * Status follows the booking (see syncWithBooking). By hand only SIGNED → COMPLETED once the
     * booking is COMPLETED, for contracts that existed before the automatic sync.
     */
    async changeStatus(id: string, status: string, actorId?: string) {
        const contract = await this.findOne(id);
        if (!(status === 'COMPLETED' && contract.status === 'SIGNED' && contract.booking.status === 'COMPLETED')) {
            throw new BadRequestException(
                'Trạng thái hợp đồng đi theo đơn đặt xe: ký → Đã ký, đơn hoàn tất → Hoàn thành, hủy đơn → Đã hủy',
            );
        }
        const updated = await this.prisma.contract.update({ where: { id }, data: { status } });
        await this.audit.log(actorId ?? null, 'STATUS', 'Contract', id, { from: contract.status, to: status });
        return updated;
    }

    /**
     * Keeps the contract in step with its booking, inside the booking's own transaction.
     * Returns the contract id when the printed PDF is now stale (caller refreshes it after commit).
     */
    static async syncWithBooking(tx: Tx, bookingId: string, event: 'CANCELLED' | 'COMPLETED' | 'UPDATED'): Promise<string | null> {
        const contract = await tx.contract.findUnique({ where: { bookingId } });
        if (!contract) return null;
        if (event === 'CANCELLED' && ['DRAFT', 'SIGNED'].includes(contract.status)) {
            await tx.contract.update({ where: { id: contract.id }, data: { status: 'CANCELLED', cancelledAt: new Date() } });
            return contract.id;
        }
        if (event === 'COMPLETED' && contract.status === 'SIGNED') {
            await tx.contract.update({ where: { id: contract.id }, data: { status: 'COMPLETED' } });
            return null;
        }
        if (event === 'UPDATED' && contract.status === 'DRAFT') {
            const b = await tx.booking.findUniqueOrThrow({ where: { id: bookingId } });
            await tx.contract.update({
                where: { id: contract.id },
                data: {
                    startDate: b.pickupDate,
                    endDate: b.returnDate,
                    totalAmount: b.totalAmount,
                    depositAmount: Math.min(contract.depositAmount ?? 0, b.totalAmount),
                },
            });
            return contract.id;
        }
        return null;
    }

    /**
     * Deleting a contract used to leave its booking CONTRACTED (or ONGOING) with no contract,
     * and a new contract could not be created for it, so the booking was stuck for good.
     * Now: only an unsigned contract before handover; the booking goes back to CONFIRMED in the
     * same transaction so a new contract can be made.
     */
    async delete(id: string, actorId?: string) {
        const contract = await this.prisma.contract.findUnique({
            where: { id },
            include: { booking: { select: { id: true, status: true, handover: { select: { id: true } } } } },
        });
        if (!contract) throw new NotFoundException('Contract not found');
        const booking = contract.booking;
        if (booking.handover || ['ONGOING', 'COMPLETED'].includes(booking.status)) {
            throw new BadRequestException(`Cannot delete the contract of a booking that is ${booking.status} / handed over`);
        }
        if (contract.status === 'SIGNED') {
            throw new BadRequestException('Hợp đồng đã ký không xóa được. Hủy đơn đặt xe để chấm dứt hợp đồng');
        }

        const deleted = await this.prisma.$transaction(async (tx) => {
            if (booking.status === 'CONTRACTED') {
                const { count } = await tx.booking.updateMany({
                    where: { id: booking.id, status: 'CONTRACTED' },
                    data: { status: 'CONFIRMED' },
                });
                if (count !== 1) throw new BadRequestException('Booking status changed, reload and try again');
            }
            return tx.contract.delete({ where: { id } });
        });

        await this.audit.log(actorId ?? null, 'DELETE', 'Contract', id, { bookingId: booking.id, bookingStatusBefore: booking.status });
        return deleted;
    }

    async attachFile(id: string, file: Express.Multer.File, actorId?: string) {
        const before = await this.findOne(id);
        if (!file) throw new BadRequestException('File is required');
        const uploaded = await this.cloudinary.uploadFile(file);
        const contract = await this.prisma.contract.update({ where: { id }, data: { fileUrl: uploaded.secure_url } });
        await this.audit.log(actorId ?? null, 'ATTACH_FILE', 'Contract', id, { before: before.fileUrl, after: contract.fileUrl });
        return contract;
    }

    // ------------------------------------------------------------------ PDF

    /**
     * The stored copy (Cloudinary) is an archive: the app always serves the PDF built from the
     * current data (GET :id/pdf), so the upload does not hold up the request that changed the contract.
     */
    refreshPdfLater(id: string) {
        void this.refreshPdf(id);
    }

    /** Rebuilds the PDF from the current data and stores its URL. Never throws: a contract stays valid without a file. */
    async refreshPdf(id: string): Promise<{ ok: boolean; error: string | null; fileUrl: string | null }> {
        try {
            const buffer = await this.renderPdf(id);
            const c = await this.prisma.contract.findUniqueOrThrow({ where: { id }, select: { contractNo: true, status: true } });
            const uploaded = await this.cloudinary.uploadFile({
                buffer,
                mimetype: 'application/pdf',
                originalname: `hop-dong-${c.contractNo}-${c.status.toLowerCase()}.pdf`,
            } as Express.Multer.File);
            await this.prisma.contract.update({ where: { id }, data: { fileUrl: uploaded.secure_url } });
            return { ok: true, error: null, fileUrl: uploaded.secure_url };
        } catch (err: any) {
            this.logger.error(`PDF for contract ${id} failed: ${err?.message ?? err}`, err?.stack);
            return { ok: false, error: err?.message ?? 'Unknown error', fileUrl: null };
        }
    }

    /** The PDF bytes, built straight from the data (download endpoint and refreshPdf). */
    async renderPdf(id: string): Promise<Buffer> {
        const c = await this.findOne(id);
        const s = await this.settings();
        return renderContractPdf({
            company: this.companyInfo(s),
            contract: {
                contractNo: c.contractNo,
                status: c.status,
                createdAt: c.createdAt,
                startDate: c.startDate ?? c.booking.pickupDate,
                endDate: c.endDate ?? c.booking.returnDate,
                totalAmount: c.totalAmount ?? c.booking.totalAmount,
                depositAmount: c.depositAmount,
                terms: c.terms || s.contractTerms || DEFAULT_CONTRACT_TERMS,
                notes: c.notes,
                customerSignature: c.customerSignature,
                employeeSignature: c.employeeSignature,
                signedBy: c.signedBy,
                createdBy: c.createdBy,
                signedAt: c.signedAt,
            },
            booking: c.booking,
        });
    }
}
