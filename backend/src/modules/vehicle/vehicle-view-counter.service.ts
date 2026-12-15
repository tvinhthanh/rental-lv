import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';
import { RedisService } from '@/shared/redis/redis.service';

/**
 * Counts vehicle page views without writing to MongoDB on every GET.
 *
 * Views are accumulated in a Redis hash and flushed to `Vehicle.viewCount` in one
 * update per vehicle every FLUSH_INTERVAL_MS. Previously each GET fired its own
 * `update ... increment`, so a burst of views on one vehicle queued many concurrent
 * writes on the same document and slowed unrelated reads.
 *
 * Trade-off: `viewCount` lags by up to one flush interval. If Redis is not ready the
 * view is written straight to the DB (the old behaviour).
 *
 * The key deliberately avoids the `vehicles:*` prefix, which VehicleService clears
 * as cache.
 */
@Injectable()
export class VehicleViewCounterService implements OnModuleInit, OnModuleDestroy {
    private static readonly PENDING_KEY = 'vehicle-views:pending';
    private static readonly FLUSH_INTERVAL_MS = 30_000;

    private readonly logger = new Logger(VehicleViewCounterService.name);
    private timer?: NodeJS.Timeout;
    private flushing = false;

    constructor(
        private readonly prisma: PrismaService,
        private readonly redisService: RedisService,
    ) { }

    onModuleInit() {
        this.timer = setInterval(() => void this.flush(), VehicleViewCounterService.FLUSH_INTERVAL_MS);
        this.timer.unref();
    }

    async onModuleDestroy() {
        if (this.timer) clearInterval(this.timer);
        await this.flush();
    }

    /** Record one view. Never throws and never blocks the request on a DB write. */
    record(vehicleId: string): void {
        const redis = this.redisService.getClient();
        if (redis && redis.status === 'ready') {
            redis.hincrby(VehicleViewCounterService.PENDING_KEY, vehicleId, 1).catch((err) => {
                this.logger.warn(`Failed to buffer view for ${vehicleId}: ${err?.message ?? err}`);
            });
            return;
        }
        this.writeToDb(vehicleId, 1);
    }

    /** Move buffered counts into MongoDB. Safe to call concurrently and across instances. */
    async flush(): Promise<void> {
        if (this.flushing) return;
        const redis = this.redisService.getClient();
        if (!redis || redis.status !== 'ready') return;

        this.flushing = true;
        // RENAME is atomic: views recorded after this point go to a fresh pending hash,
        // and two instances can never flush the same batch.
        const batchKey = `vehicle-views:flushing:${Date.now()}:${Math.random().toString(36).slice(2)}`;
        try {
            try {
                await redis.rename(VehicleViewCounterService.PENDING_KEY, batchKey);
            } catch {
                return; // nothing pending
            }
            const counts = await redis.hgetall(batchKey);
            for (const [vehicleId, raw] of Object.entries(counts)) {
                const n = Number(raw);
                if (!n) continue;
                try {
                    await this.prisma.vehicle.update({
                        where: { id: vehicleId },
                        data: { viewCount: { increment: n } },
                    });
                } catch (err: any) {
                    // Vehicle deleted (P2025): drop its views. Anything else: put them back for the next flush.
                    if (err?.code !== 'P2025') {
                        await redis.hincrby(VehicleViewCounterService.PENDING_KEY, vehicleId, n).catch(() => undefined);
                        this.logger.warn(`Failed to flush ${n} views for ${vehicleId}: ${err?.message ?? err}`);
                    }
                }
            }
            await redis.del(batchKey);
        } catch (err: any) {
            this.logger.error(`View count flush failed: ${err?.message ?? err}`);
        } finally {
            this.flushing = false;
        }
    }

    private writeToDb(vehicleId: string, n: number) {
        this.prisma.vehicle
            .update({ where: { id: vehicleId }, data: { viewCount: { increment: n } } })
            .catch((err: any) => this.logger.warn(`Failed to increment viewCount for ${vehicleId}: ${err?.message ?? err}`));
    }
}
