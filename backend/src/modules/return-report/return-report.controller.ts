import { Staff } from '@/common/access/decorators';
import { AccessService, AuthUser } from '@/common/access/access';
import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ReturnReportService } from './return-report.service';
import { CreateReturnReportDto } from './dto/create-return-report.dto';

@Staff()
@Controller('return-report')
export class ReturnReportController {
    constructor(private service: ReturnReportService, private access: AccessService) { }

    @Get(':bookingId')
    async findByBooking(@Param('bookingId') bookingId: string, @CurrentUser() user: AuthUser) {
        await this.access.assertBookingInStaffBranch(user, bookingId);
        return this.service.findByBooking(bookingId);
    }

    @Post()
    async create(@Body() dto: CreateReturnReportDto, @CurrentUser() user: AuthUser) {
        await this.access.assertBookingInStaffBranch(user, dto.bookingId);
        return this.service.create(dto, user.id);
    }

    @Get('branch/:branchId')
    async findByBranch(@Param('branchId') branchId: string, @CurrentUser() user: AuthUser) {
        await this.access.assertStaffBranch(user, branchId);
        return this.service.findByBranch(branchId);
    }
}
