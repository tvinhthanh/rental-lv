import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { BookingService } from './booking.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { UpdateBookingDto } from './dto/update-booking.dto';
import { BookingQueryDto } from './dto/booking-query.dto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AccessService, AuthUser, isStaff } from '@/common/access/access';
import { AdminOnly, Authenticated, Staff } from '@/common/access/decorators';

@Controller('bookings')
export class BookingController {
    constructor(private service: BookingService, private access: AccessService) { }

    /** Staff see all bookings; customers only their own. */
    @Get()
    @Authenticated()
    async list(@Query() query: BookingQueryDto, @CurrentUser() user: AuthUser) {
        query.customerId = await this.access.scopeCustomerId(user, query.customerId);
        return this.service.findAll(query);
    }

    /** Public: which dates a car is already taken (no customer data). */
    @Get('cars/:carId')
    getDateAvailable(@Param('carId') carId: string) {
        return this.service.getDateAvailable(carId);
    }

    /** Paged, newest first. `status` takes a comma list, e.g. CONTRACTED,ONGOING. */
    @Get('branch/:branchId')
    @Staff()
    getByBranch(
        @Param('branchId') branchId: string,
        @Query('status') status?: string,
        @Query('page') page?: string,
        @Query('limit') limit?: string,
    ) {
        return this.service.getByBranch(branchId, { status, page, limit });
    }

    @Get(':id')
    @Authenticated()
    async detail(@Param('id') id: string, @CurrentUser() user: AuthUser) {
        await this.access.assertOwnsBooking(user, id);
        return this.service.findOne(id);
    }

    /** Customers book for themselves and cannot set their own discount. */
    @Post()
    @Authenticated()
    async create(@Body() dto: CreateBookingDto, @CurrentUser() user: AuthUser) {
        if (!isStaff(user)) {
            dto.customerId = (await this.access.scopeCustomerId(user))!;
            delete dto.discountAmount;
        }
        return this.service.create(dto, user.id);
    }

    @Put(':id')
    @Staff()
    update(@Param('id') id: string, @Body() dto: UpdateBookingDto, @CurrentUser() user: AuthUser) {
        return this.service.update(id, dto, user.id);
    }

    @Patch(':id/status')
    @Staff()
    changeStatus(@Param('id') id: string, @Body() body: { status: string }, @CurrentUser() user: AuthUser) {
        return this.service.changeStatus(id, body.status, user.id);
    }

    @Patch(':id/cancel')
    @Authenticated()
    async cancel(@Param('id') id: string, @Body() body: { reason: string }, @CurrentUser() user: AuthUser) {
        await this.access.assertOwnsBooking(user, id);
        return this.service.cancel(id, body?.reason, user.id, isStaff(user));
    }

    @Delete(':id')
    @AdminOnly()
    delete(@Param('id') id: string, @CurrentUser() user: AuthUser) {
        return this.service.delete(id, user.id);
    }
}
