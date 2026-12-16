import { Process, Processor } from '@nestjs/bull';
import { Logger } from '@nestjs/common';
import { Job } from 'bull';
import { PrismaService } from '@/prisma/prisma.service';
import { AuditLogService } from '../audit-log/audit-log.service';

@Processor('booking-queue')
export class BookingProcessor {
    private readonly logger = new Logger(BookingProcessor.name);

    constructor(
        private prisma: PrismaService,
        private audit: AuditLogService
    ) {}

    @Process('auto-cancel')
    async handleAutoCancel(job: Job<{ bookingId: string }>) {
        const { bookingId } = job.data;
        this.logger.log(`Processing auto-cancel job for Booking ID: ${bookingId}`);

        try {
            const booking = await this.prisma.booking.findUnique({
                where: { id: bookingId },
                include: { deposit: { select: { id: true } } }
            });

            if (!booking) {
                this.logger.warn(`Booking with ID ${bookingId} not found. Skipping auto-cancel.`);
                return;
            }

            // The hold timeout is for bookings nobody paid for. Once a deposit is taken the customer
            // has paid, so cancelling would leave their money held on a dead booking.
            if (booking.deposit) {
                this.logger.log(`Booking ID ${bookingId} has a deposit. Not auto-cancelling.`);
                return;
            }

            // Only cancel while still PENDING. The conditional update avoids cancelling a booking
            // that staff confirmed between our read and our write.
            const cancelled = await this.prisma.$transaction(async (tx) => {
                const { count } = await tx.booking.updateMany({
                    where: { id: bookingId, status: 'PENDING' },
                    data: { status: 'CANCELLED', cancelReason: 'Tự động hủy do quá thời gian giữ xe/chưa đặt cọc.' }
                });
                if (count === 1 && booking.promotionId) {
                    await tx.promotion.updateMany({
                        where: { id: booking.promotionId, usedCount: { gt: 0 } },
                        data: { usedCount: { decrement: 1 } }
                    });
                }
                return count === 1;
            });

            if (cancelled) {
                await this.audit.log(null, 'CANCEL', 'Booking', bookingId, { reason: 'Tự động hủy (Bull Queue Timeout)', before: booking.status });
                this.logger.log(`Booking ID ${bookingId} successfully auto-cancelled.`);
            } else {
                this.logger.log(`Booking ID ${bookingId} status is ${booking.status}. No action taken.`);
            }
        } catch (error: any) {
            this.logger.error(`Failed to process auto-cancel for booking ${bookingId}: ${error?.message || error}`);
            throw error; // Re-throw so Bull knows the job failed
        }
    }
}
