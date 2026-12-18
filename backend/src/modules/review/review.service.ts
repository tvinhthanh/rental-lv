import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { CreateReviewDto } from './dto/create-review.dto';
import { UpdateReviewDto } from './dto/update-review.dto';
import { ReviewQueryDto } from './dto/review-query.dto';
import { paginate } from '@/common/utils/pagination';

/** What any visitor may see of a review: never the reviewer's documents, contact or booking money. */
const REVIEW_INCLUDE = {
    customer: { select: { id: true, fullName: true, avatarUrl: true } },
    vehicle: { select: { id: true, name: true, licensePlate: true, slug: true } },
    booking: { select: { id: true } },
} as const;

@Injectable()
export class ReviewService {
    constructor(
        private prisma: PrismaService,
        private audit: AuditLogService
    ) { }

    async findAll(query: ReviewQueryDto) {
        const { page, limit, skip } = paginate(query);

        const where: any = {};

        if (query.vehicleId) where.vehicleId = query.vehicleId;
        if (query.customerId) where.customerId = query.customerId;
        if (query.bookingId) where.bookingId = query.bookingId;
        if (query.minRating) where.rating = { gte: query.minRating };

        const [items, total] = await this.prisma.$transaction([
            this.prisma.review.findMany({
                where,
                skip,
                take: limit,
                orderBy: { createdAt: 'desc' },
                include: REVIEW_INCLUDE
            }),
            this.prisma.review.count({ where })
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
        const review = await this.prisma.review.findUnique({
            where: { id },
            include: REVIEW_INCLUDE
        });
        if (!review) throw new NotFoundException('Review not found');
        return review;
    }

    /** A review always belongs to a COMPLETED booking; customer and vehicle are taken from it. */
    async create(dto: CreateReviewDto, actorId?: string, opts: { onBehalf?: boolean } = {}) {
        if (!dto.bookingId) throw new BadRequestException('bookingId is required');
        const booking = await this.prisma.booking.findUnique({
            where: { id: dto.bookingId }
        });
        if (!booking) {
            throw new BadRequestException('Booking not found');
        }
        if (booking.status !== 'COMPLETED') {
            throw new BadRequestException('Only completed bookings can be reviewed');
        }
        // The review is about the car that was actually rented, by the customer who rented it.
        const vehicleId = booking.vehicleId;
        const customerId = booking.customerId;
        // Check if review already exists for this booking
        const existingReview = await this.prisma.review.findUnique({
            where: { bookingId: dto.bookingId }
        });
        if (existingReview) {
            throw new BadRequestException('Review already exists for this booking');
        }

        // Validate customer exists
        const customer = await this.prisma.customer.findUnique({
            where: { id: customerId }
        });
        if (!customer) {
            throw new BadRequestException('Customer not found');
        }

        // Validate vehicle exists
        const vehicle = await this.prisma.vehicle.findUnique({
            where: { id: vehicleId }
        });
        if (!vehicle) {
            throw new BadRequestException('Vehicle not found');
        }

        const review = await this.prisma.review.create({
            data: {
                bookingId: dto.bookingId,
                customerId: customerId,
                vehicleId: vehicleId,
                rating: dto.rating,
                comment: dto.comment
            },
            include: REVIEW_INCLUDE
        });

        // Update vehicle rating and review count
        await this.updateVehicleRating(vehicleId);

        await this.audit.log(actorId ?? null, 'CREATE', 'Review', review.id, { ...review, source: opts.onBehalf ? 'STAFF' : 'CUSTOMER' });
        return review;
    }

    async update(id: string, dto: UpdateReviewDto, actorId?: string) {
        const existing = await this.findOne(id);

        const review = await this.prisma.review.update({
            where: { id },
            data: {
                rating: dto.rating,
                comment: dto.comment
            },
            include: REVIEW_INCLUDE
        });

        // Update vehicle rating if rating changed
        if (dto.rating && dto.rating !== existing.rating) {
            await this.updateVehicleRating(review.vehicleId);
        }

        await this.audit.log(actorId ?? null, 'UPDATE', 'Review', id, {
            before: existing,
            after: review
        });
        return review;
    }

    async delete(id: string, actorId?: string) {
        const review = await this.findOne(id);
        const vehicleId = review.vehicleId;

        await this.prisma.review.delete({ where: { id } });

        // Update vehicle rating after deletion
        await this.updateVehicleRating(vehicleId);

        await this.audit.log(actorId ?? null, 'DELETE', 'Review', id);
    }

    /** Average computed in the database instead of loading every review. */
    private async updateVehicleRating(vehicleId: string) {
        const agg = await this.prisma.review.aggregate({ where: { vehicleId }, _avg: { rating: true }, _count: true });
        await this.prisma.vehicle.update({
            where: { id: vehicleId },
            data: { rating: Math.round((agg._avg.rating ?? 0) * 10) / 10, reviewCount: agg._count }
        });
    }
}

