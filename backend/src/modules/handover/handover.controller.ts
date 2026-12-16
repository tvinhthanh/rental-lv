import { Staff } from '@/common/access/decorators';
import { AccessService, AuthUser } from '@/common/access/access';
import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { HandoverService } from './handover.service';
import { CreateHandoverDto } from './dto/create-handover.dto';

@Staff()
@Controller('handover')
export class HandoverController {
    constructor(private service: HandoverService, private access: AccessService) { }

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
    async create(@Body() dto: CreateHandoverDto, @CurrentUser() user: AuthUser) {
        await this.access.assertBookingInStaffBranch(user, dto.bookingId);
        return this.service.create(dto, user.id);
    }
}
