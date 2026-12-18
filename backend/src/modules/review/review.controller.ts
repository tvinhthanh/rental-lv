import { AdminOnly, Authenticated } from '@/common/access/decorators';
import { BadRequestException, Body, ForbiddenException, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import { ReviewService } from './review.service';
import { ReviewQueryDto } from './dto/review-query.dto';
import { CreateReviewDto } from './dto/create-review.dto';
import { UpdateReviewDto } from './dto/update-review.dto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AccessService, AuthUser, isAdmin, isStaff } from '@/common/access/access';

@Controller('reviews')
export class ReviewController {
    constructor(private service: ReviewService, private access: AccessService) { }

    @Get()
    list(@Query() query: ReviewQueryDto) {
        return this.service.findAll(query);
    }

    @Get(':id')
    detail(@Param('id') id: string) {
        return this.service.findOne(id);
    }

    /**
     * Every review is tied to a COMPLETED booking (one review per booking, checked in the service).
     * Customers review their own bookings; an ADMIN may enter one on a customer's behalf (recorded
     * in the audit log with the admin as actor). Employees cannot post reviews.
     */
    @Post()
    @Authenticated()
    async create(@Body() dto: CreateReviewDto, @CurrentUser() user: AuthUser) {
        if (!dto.bookingId) throw new BadRequestException('bookingId is required');
        if (isStaff(user)) {
            if (!isAdmin(user)) throw new ForbiddenException('Chỉ khách hàng (hoặc quản trị viên nhập hộ) được đăng đánh giá');
        } else {
            await this.access.assertOwnsBooking(user, dto.bookingId);
        }
        return this.service.create(dto, user.id, { onBehalf: isAdmin(user) });
    }

    @AdminOnly()
    @Put(':id')
    update(@Param('id') id: string, @Body() dto: UpdateReviewDto) {
        return this.service.update(id, dto);
    }

    @AdminOnly()
    @Delete(':id')
    delete(@Param('id') id: string) {
        return this.service.delete(id);
    }
}

