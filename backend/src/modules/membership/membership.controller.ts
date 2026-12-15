import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthUser } from '@/common/access/access';
import { Authenticated, Staff } from '@/common/access/decorators';
import { MembershipService } from './membership.service';
import { CheckoutMembershipDto, MembershipOrderQueryDto } from './dto';

@Controller('membership')
export class MembershipController {
    constructor(private service: MembershipService) { }

    /** Public: plans and prices. */
    @Get('plans')
    plans() {
        return this.service.plans();
    }

    @Get('me')
    @Authenticated()
    me(@CurrentUser() user: AuthUser) {
        return this.service.me(user);
    }

    @Post('checkout')
    @Authenticated()
    checkout(@Body() dto: CheckoutMembershipDto, @CurrentUser() user: AuthUser) {
        return this.service.checkout(user, dto);
    }

    /** Staff see all orders; customers their own. */
    @Get('orders')
    @Authenticated()
    orders(@Query() query: MembershipOrderQueryDto, @CurrentUser() user: AuthUser) {
        return this.service.orders(user, query);
    }

    @Post('orders/:id/confirm')
    @Staff()
    confirm(@Param('id') id: string, @CurrentUser() user: AuthUser) {
        return this.service.confirmCash(id, user);
    }

    @Post('orders/:id/cancel')
    @Authenticated()
    cancel(@Param('id') id: string, @CurrentUser() user: AuthUser) {
        return this.service.cancel(id, user);
    }
}
