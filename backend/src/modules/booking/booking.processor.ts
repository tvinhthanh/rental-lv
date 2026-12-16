import { Process, Processor } from '@nestjs/bull';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Job } from 'bull';
import { BookingService } from './booking.service';

/** Cancels a booking 30 minutes after creation if it is still PENDING with no deposit. */
@Processor('booking-queue')
export class BookingProcessor {
    private readonly logger = new Logger(BookingProcessor.name);

    constructor(private bookings: BookingService) {}

    @Process('auto-cancel')
    async handleAutoCancel(job: Job<{ bookingId: string }>) {
        const { bookingId } = job.data;
        this.logger.log(`Processing auto-cancel job for Booking ID: ${bookingId}`);
        try {
            const cancelled = await this.bookings.autoCancelUnpaid(bookingId, 'Bull Queue Timeout');
            this.logger.log(cancelled
                ? `Booking ID ${bookingId} successfully auto-cancelled.`
                : `Booking ID ${bookingId} is not an unpaid PENDING booking. No action taken.`);
        } catch (error: any) {
            this.logger.error(`Failed to process auto-cancel for booking ${bookingId}: ${error?.message || error}`);
            throw error; // Re-throw so Bull knows the job failed
        }
    }
}

/**
 * The Bull job is only queued while Redis is up, so with Redis down PENDING bookings held the car
 * for good. This sweep does not depend on Redis: every 5 minutes it cancels PENDING bookings older
 * than the hold time with no deposit, through the same path as the job (autoCancelUnpaid), which is
 * conditional and so safe to run alongside it or on several instances.
 */
@Injectable()
export class PendingBookingSweeper implements OnModuleInit, OnModuleDestroy {
    private static readonly INTERVAL_MS = 5 * 60 * 1000;
    private readonly logger = new Logger(PendingBookingSweeper.name);
    private timer?: NodeJS.Timeout;
    private running = false;

    constructor(private bookings: BookingService) {}

    onModuleInit() {
        this.timer = setInterval(() => void this.sweep(), PendingBookingSweeper.INTERVAL_MS);
        this.timer.unref();
        // First pass shortly after boot, so bookings left over from downtime do not wait 5 minutes.
        setTimeout(() => void this.sweep(), 30 * 1000).unref();
    }

    onModuleDestroy() {
        if (this.timer) clearInterval(this.timer);
    }

    /** Returns how many bookings were cancelled. */
    async sweep() {
        if (this.running) return 0;
        this.running = true;
        let cancelled = 0;
        try {
            const ids = await this.bookings.findExpiredPendingIds();
            for (const id of ids) {
                try {
                    if (await this.bookings.autoCancelUnpaid(id, 'quét định kỳ')) cancelled++;
                } catch (err: any) {
                    this.logger.warn(`Auto-cancel sweep failed for booking ${id}: ${err?.message || err}`);
                }
            }
            if (cancelled) this.logger.log(`Auto-cancel sweep cancelled ${cancelled} expired PENDING booking(s).`);
        } catch (err: any) {
            this.logger.error(`Auto-cancel sweep failed: ${err?.message || err}`);
        } finally {
            this.running = false;
        }
        return cancelled;
    }
}
