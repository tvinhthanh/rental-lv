import { AdminOnly, Authenticated } from '@/common/access/decorators';
import { BadRequestException, Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import { ReviewService } from './review.service';
import { ReviewQueryDto } from './dto/review-query.dto';
import { CreateReviewDto } from './dto/create-review.dto';
import { UpdateReviewDto } from './dto/update-review.dto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AccessService, AuthUser, isStaff } from '@/common/access/access';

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

    /** Customers review only their own completed bookings; staff may post on behalf of a customer. */
    @Post()
    @Authenticated()
    async create(@Body() dto: CreateReviewDto, @CurrentUser() user: AuthUser) {
        if (!isStaff(user)) {
            dto.customerId = (await this.access.scopeCustomerId(user))!;
            if (!dto.bookingId) throw new BadRequestException('bookingId is required');
            await this.access.assertOwnsBooking(user, dto.bookingId);
        }
        return this.service.create(dto, user.id);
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

