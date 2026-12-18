import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { CreateReturnReportDto } from './dto/create-return-report.dto';
import { BillingService, RETURN_SURCHARGE_TYPES } from '../billing/billing.service';
import { clearVehicleCache, syncVehicleStatus } from '../vehicle/vehicle-status';
import { RedisService } from '@/shared/redis/redis.service';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** Late-return surcharge created here; replaced together with the other return surcharges on re-submit. */
const LATE_RETURN_TYPE = 'LATE_RETURN';
/** SystemConfig key (hours, may be fractional) overriding the default grace period before a late fee applies. */
const LATE_GRACE_SETTING_KEY = 'lateReturnGraceHours';
const DEFAULT_LATE_GRACE_HOURS = 1;

@Injectable()
export class ReturnReportService {
    constructor(
        private prisma: PrismaService,
        private audit: AuditLogService,
        private billing: BillingService,
        @Optional() private redis?: RedisService
    ) { }

    async findByBooking(bookingId: string) {
        return this.prisma.returnReport.findUnique({
            where: { bookingId },
            include: {
                booking: true,
                returnBranch: true
            }
        });
    }

    async create(dto: CreateReturnReportDto, actorId?: string) {
        const booking = await this.prisma.booking.findUnique({
            where: { id: dto.bookingId },
            include: {
                invoice: true,
                vehicle: { include: { priceList: true } },
                contract: true,
                deposit: true,
                handover: true
            }
        });
        if (!booking) throw new NotFoundException('Booking not found');

        if (booking.status !== 'ONGOING') {
            throw new BadRequestException('Booking must be ONGOING before creating return report');
        }

        if (!booking.contract) {
            throw new BadRequestException('Contract must be created before return report');
        }

        if (!booking.deposit) {
            throw new BadRequestException('Deposit must be created before return report');
        }

        if (!booking.handover) {
            throw new BadRequestException('Handover must be created before return report');
        }

        const handover = booking.handover;
        const photoUrls = dto.photoUrls ?? [];
        const evidenceUrl = photoUrls[0];
        const occurredAt = new Date();

        // Surcharges derived from this report. Re-submitting the report replaces them instead of adding duplicates.
        const surcharges: Array<{ name: string; amount: number; description?: string; surchargeType: string }> = [];
        if (dto.fuelSurchargeAmount && handover.fuelLevelStart != null && dto.fuelLevelEnd != null && dto.fuelLevelEnd < handover.fuelLevelStart) {
            surcharges.push({
                name: 'Fuel shortage',
                amount: dto.fuelSurchargeAmount,
                description: `Fuel level on return (${dto.fuelLevelEnd}%) is lower than pickup (${handover.fuelLevelStart}%)`,
                surchargeType: 'FUEL_SHORTAGE',
            });
        }
        if (dto.overKmSurchargeAmount && handover.odoStart != null && dto.odoEnd != null && dto.odoEnd > handover.odoStart) {
            surcharges.push({
                name: 'Over mileage',
                amount: dto.overKmSurchargeAmount,
                description: `Mileage exceeded: ${handover.odoStart} km → ${dto.odoEnd} km (over ${dto.odoEnd - handover.odoStart} km)`,
                surchargeType: 'OVER_MILEAGE',
            });
        }
        if (dto.damageSurchargeAmount && dto.damageNote) {
            const photos = photoUrls.length
                ? `\n\nẢnh đính kèm (${photoUrls.length} ảnh):\n${photoUrls.map((url, i) => `${i + 1}. ${url}`).join('\n')}`
                : '';
            surcharges.push({ name: 'Damage fee', amount: dto.damageSurchargeAmount, description: dto.damageNote + photos, surchargeType: 'DAMAGE' });
        }
        if (dto.extraCharge && dto.extraCharge > 0) {
            surcharges.push({ name: 'Extra charge', amount: dto.extraCharge, description: dto.note || 'Phí phát sinh khác', surchargeType: 'OTHER' });
        }

        const returnBranchId = dto.returnBranchId ?? booking.returnBranchId ?? undefined;
        if (returnBranchId && !/^[a-f\d]{24}$/i.test(returnBranchId)) throw new BadRequestException('Chi nhánh trả xe không hợp lệ');
        const graceMs = (await this.lateGraceHours()) * HOUR_MS;

        const data = {
            bookingId: dto.bookingId,
            odoEnd: dto.odoEnd,
            fuelLevelEnd: dto.fuelLevelEnd,
            damageNote: dto.damageNote,
            extraCharge: dto.extraCharge,
            condition: dto.condition,
            checklist: dto.checklist,
            returnBranchId,
            note: dto.note,
            photoUrls,
        };

        // All-or-nothing: report, invoice, surcharges and deposit move together.
        const { report, existing } = await this.prisma.$transaction(async (tx) => {
            const existing = await tx.returnReport.findUnique({ where: { bookingId: dto.bookingId } });
            if (returnBranchId && returnBranchId !== booking.vehicle.branchId) {
                const branch = await tx.branch.findUnique({ where: { id: returnBranchId }, select: { id: true } });
                if (!branch) throw new BadRequestException('Chi nhánh trả xe không tồn tại');
            }
            const report = existing
                ? await tx.returnReport.update({ where: { bookingId: dto.bookingId }, data })
                : await tx.returnReport.create({ data });

            // Late return: the car came back when the first report was made (a re-submit keeps that time).
            const returnedAt = existing?.createdAt ?? occurredAt;
            const lateMs = returnedAt.getTime() - booking.returnDate.getTime();
            const allSurcharges = [...surcharges];
            if (lateMs > graceMs) {
                const v = booking.vehicle;
                // Same daily rate as BookingService.calcPrice.
                const dailyRate = v.overridePriceEnabled && v.overrideDailyRate ? v.overrideDailyRate : v.priceList?.dailyRate;
                if (dailyRate) {
                    const lateDays = Math.ceil(lateMs / DAY_MS);
                    const lateHours = Math.ceil(lateMs / HOUR_MS);
                    allSurcharges.push({
                        name: 'Late return',
                        amount: lateDays * dailyRate,
                        description: `Trả xe trễ ${lateHours} giờ so với hẹn (${booking.returnDate.toISOString()}): ${lateDays} ngày × ${Math.round(dailyRate)}`,
                        surchargeType: LATE_RETURN_TYPE,
                    });
                }
            }

            // The car is now at the return branch, with the odometer read on return.
            const vehicleData: { branchId?: string; mileage?: number } = {};
            if (returnBranchId && returnBranchId !== booking.vehicle.branchId) vehicleData.branchId = returnBranchId;
            if (dto.odoEnd != null && dto.odoEnd > (booking.vehicle.mileage ?? 0)) vehicleData.mileage = dto.odoEnd;
            if (Object.keys(vehicleData).length) {
                await tx.vehicle.update({ where: { id: booking.vehicleId }, data: vehicleData });
            }
            // The car is back: no longer RENTED (AVAILABLE, or MAINTENANCE if a ticket is due; manual holds kept).
            await syncVehicleStatus(tx, booking.vehicleId);

            // Invoice subtotal = base amount, discount counted once (it used to start from the
            // already-discounted total and subtract the discount again).
            const invoice = booking.invoice ?? (await this.billing.createInvoiceForBooking(tx, booking.id));

            await tx.surcharge.deleteMany({
                where: { invoiceId: invoice.id, surchargeType: { in: [...RETURN_SURCHARGE_TYPES, LATE_RETURN_TYPE] } },
            });
            if (allSurcharges.length) {
                await tx.surcharge.createMany({
                    data: allSurcharges.map((x) => ({
                        ...x,
                        amount: Math.round(x.amount),
                        invoiceId: invoice.id,
                        occurredAt,
                        evidenceUrl,
                        createdBy: actorId,
                        status: 'ACTIVE',
                    })),
                });
            }

            // Use what is left of the deposit against the invoice, through the deposit ledger
            // (capped at the amount due), so the same money cannot also be refunded.
            const deposit = await tx.deposit.findUnique({ where: { bookingId: booking.id } });
            const fresh = await tx.invoice.findUnique({ where: { id: invoice.id } });
            if (deposit && fresh) {
                const available = deposit.totalAmount - deposit.usedAmount - deposit.refundedAmount;
                await this.billing.applyDepositTx(tx, invoice.id, fresh.depositApplied + Math.max(available, 0));
            }
            await this.billing.recalcInvoiceTotals(invoice.id, tx);
            return { report, existing };
        });

        await clearVehicleCache(this.redis);
        if (existing) await this.audit.log(actorId ?? null, 'UPDATE', 'ReturnReport', existing.id, { before: existing, after: report });
        else await this.audit.log(actorId ?? null, 'CREATE', 'ReturnReport', report.id, report);
        return report;
    }

    private async lateGraceHours() {
        const row = await this.prisma.systemConfig.findUnique({ where: { key: LATE_GRACE_SETTING_KEY } });
        const hours = row ? Number(row.value) : NaN;
        return Number.isFinite(hours) && hours >= 0 ? hours : DEFAULT_LATE_GRACE_HOURS;
    }

    async findByBranch(branchId: string) {
        // Return reports of bookings from this branch OR returned at this branch
        const items = await this.prisma.returnReport.findMany({
            where: { OR: [{ booking: { branchId } }, { returnBranchId: branchId }] },
            include: {
                booking: { include: { customer: true, vehicle: { include: { category: true, branch: true } }, branch: true } },
                returnBranch: true
            },
            orderBy: { createdAt: 'desc' }
        });
        return { items, total: items.length };
    }
}
