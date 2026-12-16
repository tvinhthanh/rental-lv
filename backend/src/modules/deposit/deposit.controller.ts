import { Staff } from '@/common/access/decorators';
import { AccessService, AuthUser } from '@/common/access/access';
import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { DepositService } from './deposit.service';
import { CreateDepositDto } from './dto/create-deposit.dto';
import { CreateDepositDetailDto } from './dto/create-deposit-detail.dto';
import { RefundDepositDto } from './dto/refund-deposit.dto';
import { ApplySurchargeDto } from './dto/apply-surcharge.dto';

/** Employees work only on deposits of bookings picked up or returned at their branch; admins on all. */
@Staff()
@Controller('deposit')
export class DepositController {
    constructor(private service: DepositService, private access: AccessService) { }

    @Get('detail/:depositId')
    async detailList(@Param('depositId') depositId: string, @CurrentUser() user: AuthUser) {
        await this.access.assertDepositInStaffBranch(user, depositId);
        return this.service.listDetails(depositId);
    }

    @Get('branch/:branchId')
    async findByBranch(@Param('branchId') branchId: string, @CurrentUser() user: AuthUser) {
        await this.access.assertStaffBranch(user, branchId);
        return this.service.findByBranch(branchId);
    }

    @Get(':bookingId')
    async findByBooking(@Param('bookingId') bookingId: string, @CurrentUser() user: AuthUser) {
        await this.access.assertBookingInStaffBranch(user, bookingId);
        return this.service.findByBooking(bookingId);
    }

    @Post()
    async create(@Body() dto: CreateDepositDto, @CurrentUser() user: AuthUser) {
        await this.access.assertBookingInStaffBranch(user, dto.bookingId);
        return this.service.create(dto, user.id);
    }

    @Post('detail')
    async addDetail(@Body() dto: CreateDepositDetailDto, @CurrentUser() user: AuthUser) {
        await this.access.assertDepositInStaffBranch(user, dto.depositId);
        return this.service.addDetail(dto, user.id);
    }

    @Post(':id/refund')
    async refund(@Param('id') id: string, @Body() dto: RefundDepositDto, @CurrentUser() user: AuthUser) {
        await this.access.assertDepositInStaffBranch(user, id);
        return this.service.refund(id, dto, user.id);
    }

    @Post(':id/apply-surcharge')
    async applySurcharge(@Param('id') id: string, @Body() dto: ApplySurchargeDto, @CurrentUser() user: AuthUser) {
        await this.access.assertDepositInStaffBranch(user, id);
        return this.service.applySurcharge(id, dto, user.id);
    }
}
