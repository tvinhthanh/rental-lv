import { Body, Controller, Delete, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { NotificationService } from './notification.service';
import { NotificationQueryDto } from './dto/notification-query.dto';
import { CreateNotificationDto } from './dto/create-notification.dto';
import { UpdateNotificationDto } from './dto/update-notification.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthUser, isAdmin } from '@/common/access/access';
import { AdminOnly } from '@/common/access/decorators';

@Controller('notifications')
@UseGuards(JwtAuthGuard)
export class NotificationController {
    constructor(private service: NotificationService) { }

    @Get()
    list(@Query() query: NotificationQueryDto, @CurrentUser() user: AuthUser) {
        // Only an admin may look up another user's notifications; everyone else sees their own.
        if (!isAdmin(user) || !query.userId) query.userId = user.id;
        return this.service.findAll(query);
    }

    @Get('unread-count')
    getUnreadCount(@CurrentUser() user: any) {
        return this.service.getUnreadCount(user.id);
    }

    @Get(':id')
    detail(@Param('id') id: string, @CurrentUser() user: AuthUser) {
        return this.service.findOneFor(id, user);
    }

    /** Admin only: an employee could otherwise send arbitrary messages to any account (phishing). */
    @Post()
    @AdminOnly()
    create(@Body() dto: CreateNotificationDto) {
        return this.service.create(dto);
    }

    @Put(':id/read')
    markAsRead(@Param('id') id: string, @CurrentUser() user: any) {
        return this.service.markAsRead(id, user.id);
    }

    @Put('mark-all-read')
    markAllAsRead(@CurrentUser() user: any) {
        return this.service.markAllAsRead(user.id);
    }

    @Put(':id')
    async update(@Param('id') id: string, @Body() dto: UpdateNotificationDto, @CurrentUser() user: AuthUser) {
        await this.service.findOneFor(id, user);
        return this.service.update(id, dto, user.id);
    }

    @Delete(':id')
    async delete(@Param('id') id: string, @CurrentUser() user: AuthUser) {
        await this.service.findOneFor(id, user);
        return this.service.delete(id, user.id);
    }
}

