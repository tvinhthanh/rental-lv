import { AdminOnly, Authenticated, Staff } from '@/common/access/decorators';
import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { HandoverService } from './handover.service';
import { CreateHandoverDto } from './dto/create-handover.dto';

@Staff()
@Controller('handover')
export class HandoverController {
    constructor(private service: HandoverService) { }

    @Get('branch/:branchId')
    findByBranch(@Param('branchId') branchId: string) {
        return this.service.findByBranch(branchId);
    }

    @Get(':bookingId')
    findByBooking(@Param('bookingId') bookingId: string) {
        return this.service.findByBooking(bookingId);
    }

    @Post()
    create(@Body() dto: CreateHandoverDto) {
        return this.service.create(dto);
    }
}
