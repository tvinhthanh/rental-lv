import { Controller, Get, Param, Patch, UseGuards, Req } from '@nestjs/common';
import { ChatService } from './chat.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Staff } from '@/common/access/decorators';

@Controller('chat')
@UseGuards(JwtAuthGuard)
export class ChatController {
    constructor(private chatService: ChatService) {}

    @Get('history')
    async getMyHistory(@Req() req: any) {
        const userId = req.user.id || req.user.sub;
        return this.chatService.getSupportHistory(userId);
    }

    @Get('history/:customerId')
    @Staff()
    async getHistoryForAdmin(@Param('customerId') customerId: string) {
        return this.chatService.getSupportHistory(customerId);
    }

    @Get('conversations')
    @Staff()
    async getConversations() {
        return this.chatService.getConversations();
    }

    @Patch('read/:customerId')
    @Staff()
    async markAsRead(@Param('customerId') customerId: string) {
        return this.chatService.markAsRead(customerId);
    }
}
