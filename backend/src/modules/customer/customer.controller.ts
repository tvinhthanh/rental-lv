import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { CustomerService } from './customer.service';
import { CustomerQueryDto } from './dto/customer-query.dto';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AccessService, AuthUser, isStaff } from '@/common/access/access';
import { AdminOnly, Authenticated, Staff } from '@/common/access/decorators';
import { MembershipService } from '../membership/membership.service';

@Controller('customers')
@Authenticated()
export class CustomerController {
    constructor(private service: CustomerService, private access: AccessService, private membership: MembershipService) { }

    @Get()
    @Staff()
    list(@Query() query: CustomerQueryDto) {
        return this.service.findAll(query);
    }

    /** Customers who booked at this branch, newest booking first, with booking count and spend there. */
    @Get('branch/:branchId')
    @Staff()
    async byBranch(@Param('branchId') branchId: string, @CurrentUser() user: AuthUser, @Query('page') page?: string, @Query('limit') limit?: string) {
        await this.access.assertStaffBranch(user, branchId);
        return this.service.findByBranch(branchId, { page, limit });
    }

    @Get('user/:userId')
    getByUserId(@Param('userId') userId: string, @CurrentUser() user: AuthUser) {
        this.access.assertSelfOrStaff(user, userId);
        return this.service.getByUserId(userId);
    }

    @Get(':id')
    async detail(@Param('id') id: string, @CurrentUser() user: AuthUser) {
        await this.access.assertOwnsCustomer(user, id);
        return this.service.findOne(id);
    }

    /** Customers may only create their own profile; staff may create any. */
    @Post()
    create(@Body() dto: CreateCustomerDto, @CurrentUser() user: AuthUser) {
        if (!isStaff(user)) dto.userId = user.id;
        return this.service.create(dto, user.id);
    }

    @Put(':id')
    async update(@Param('id') id: string, @Body() dto: UpdateCustomerDto, @CurrentUser() user: AuthUser) {
        await this.access.assertOwnsCustomer(user, id);
        return this.service.update(id, dto, user.id);
    }

    @Patch(':id/loyalty/:points')
    @Staff()
    updateLoyalty(@Param('id') id: string, @Param('points') points: number, @CurrentUser() user: AuthUser) {
        return this.service.updateLoyalty(id, Number(points), user.id);
    }

    @Delete(':id')
    @AdminOnly()
    delete(@Param('id') id: string, @CurrentUser() user: AuthUser) {
        return this.service.delete(id, user.id);
    }

    /**
     * Staff override (e.g. compensation): set a paid plan for N months (default 1) or BASIC.
     * Customers buy plans through /membership/checkout.
     */
    @Patch(':id/membership')
    @Staff()
    upgradeMembership(@Param('id') id: string, @Body() body: { membershipTier: string; months?: number }, @CurrentUser() user: AuthUser) {
        return this.membership.setByStaff(id, body.membershipTier, body.months, user.id);
    }
}
