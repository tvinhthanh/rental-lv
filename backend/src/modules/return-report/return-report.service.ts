import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { CreateReturnReportDto } from './dto/create-return-report.dto';
import { BillingService, RETURN_SURCHARGE_TYPES } from '../billing/billing.service';

@Injectable()
export class ReturnReportService {
    constructor(
        private prisma: PrismaService,
        private audit: AuditLogService,
        private billing: BillingService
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

        const data = {
            bookingId: dto.bookingId,
            odoEnd: dto.odoEnd,
            fuelLevelEnd: dto.fuelLevelEnd,
            damageNote: dto.damageNote,
            extraCharge: dto.extraCharge,
            condition: dto.condition,
            checklist: dto.checklist,
            returnBranchId: dto.returnBranchId,
            note: dto.note,
            photoUrls,
        };

        // All-or-nothing: report, invoice, surcharges and deposit move together.
        const { report, existing } = await this.prisma.$transaction(async (tx) => {
            const existing = await tx.returnReport.findUnique({ where: { bookingId: dto.bookingId } });
            const report = existing
                ? await tx.returnReport.update({ where: { bookingId: dto.bookingId }, data })
                : await tx.returnReport.create({ data });

            // Invoice subtotal = base amount, discount counted once (it used to start from the
            // already-discounted total and subtract the discount again).
            const invoice = booking.invoice ?? (await this.billing.createInvoiceForBooking(tx, booking.id));

            await tx.surcharge.deleteMany({ where: { invoiceId: invoice.id, surchargeType: { in: RETURN_SURCHARGE_TYPES } } });
            if (surcharges.length) {
                await tx.surcharge.createMany({
                    data: surcharges.map((x) => ({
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

        if (existing) await this.audit.log(actorId ?? null, 'UPDATE', 'ReturnReport', existing.id, { before: existing, after: report });
        else await this.audit.log(actorId ?? null, 'CREATE', 'ReturnReport', report.id, report);
        return report;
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
