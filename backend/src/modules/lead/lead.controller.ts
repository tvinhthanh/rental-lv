import { Body, Controller, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { Request } from 'express';
import { Staff } from '@/common/access/decorators';
import { AuthUser } from '@/common/access/access';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CreateLeadDto, LeadQueryDto, UpdateLeadDto } from './lead.dto';
import { LeadService } from './lead.service';

@Controller('leads')
export class LeadController {
    constructor(private service: LeadService) { }

    /** Public: a visitor asks to be called back. Answers only {ok:true}. */
    @Post()
    submit(@Body() dto: CreateLeadDto, @Req() req: Request) {
        // The socket address, not X-Forwarded-For: a client can put anything in that header.
        const ip = req.socket?.remoteAddress ?? 'unknown';
        return this.service.submit(dto, ip);
    }

    @Get()
    @Staff()
    list(@Query() query: LeadQueryDto, @CurrentUser() user: AuthUser) {
        return this.service.list(query, user);
    }

    /** Record a call: CONTACTED (another attempt) or LOST, with a note. */
    @Patch(':id')
    @Staff()
    update(@Param('id') id: string, @Body() dto: UpdateLeadDto, @CurrentUser() user: AuthUser) {
        return this.service.update(id, dto, user);
    }

    @Post(':id/convert')
    @Staff()
    convert(@Param('id') id: string, @CurrentUser() user: AuthUser) {
        return this.service.convert(id, user);
    }
}
