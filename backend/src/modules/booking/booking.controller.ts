import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { BookingService } from './booking.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { UpdateBookingDto } from './dto/update-booking.dto';
import { BookingQueryDto } from './dto/booking-query.dto';
import { QuoteBookingDto } from './dto/quote-booking.dto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AccessService, AuthUser, isStaff } from '@/common/access/access';
import { AdminOnly, Authenticated, Staff } from '@/common/access/decorators';

@Controller('bookings')
export class BookingController {
    constructor(private service: BookingService, private access: AccessService) { }

    /** Admins see all bookings, employees their branch's, customers only their own. */
    @Get()
    @Authenticated()
    async list(@Query() query: BookingQueryDto, @CurrentUser() user: AuthUser) {
        query.customerId = await this.access.scopeCustomerId(user, query.customerId);
        if (isStaff(user)) query.branchId = await this.access.scopeStaffBranchId(user, query.branchId);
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
    async getByBranch(
        @Param('branchId') branchId: string,
        @CurrentUser() user: AuthUser,
        @Query('status') status?: string,
        @Query('page') page?: string,
        @Query('limit') limit?: string,
    ) {
        await this.access.assertStaffBranch(user, branchId);
        return this.service.getByBranch(branchId, { status, page, limit });
    }

    @Get(':id')
    @Authenticated()
    async detail(@Param('id') id: string, @CurrentUser() user: AuthUser) {
        await this.access.assertOwnsBooking(user, id);
        return this.service.findOne(id);
    }

    /**
     * Price preview with the server's formula and discount rule (what POST /bookings would charge).
     * Customers get their own paid-plan discount; staff may name a customer. Declared before ':id' routes.
     */
    @Post('quote')
    @Authenticated()
    async quote(@Body() dto: QuoteBookingDto, @CurrentUser() user: AuthUser) {
        const customerId = isStaff(user) ? dto.customerId : (await this.access.customerIdOf(user)) ?? undefined;
        return this.service.quote(dto, customerId);
    }

    /** Customers book for themselves and cannot set their own discount; employees book at their own branch. */
    @Post()
    @Authenticated()
    async create(@Body() dto: CreateBookingDto, @CurrentUser() user: AuthUser) {
        if (!isStaff(user)) {
            dto.customerId = (await this.access.scopeCustomerId(user))!;
            delete dto.discountAmount;
        } else {
            // Employees open bookings for pickup at their own branch only (the pickup branch is the vehicle's).
            await this.access.assertVehicleInStaffBranch(user, dto.vehicleId);
            if (dto.branchId) await this.access.assertStaffBranch(user, dto.branchId);
        }
        return this.service.create(dto, user.id);
    }

    @Put(':id')
    @Staff()
    async update(@Param('id') id: string, @Body() dto: UpdateBookingDto, @CurrentUser() user: AuthUser) {
        await this.access.assertBookingInStaffBranch(user, id);
        return this.service.update(id, dto, user.id);
    }

    @Patch(':id/status')
    @Staff()
    async changeStatus(@Param('id') id: string, @Body() body: { status: string }, @CurrentUser() user: AuthUser) {
        await this.access.assertBookingInStaffBranch(user, id);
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
