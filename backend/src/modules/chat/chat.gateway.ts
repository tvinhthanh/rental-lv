import { jwtSecret } from '@/common/auth/jwt-secret';
import {
    WebSocketGateway,
    WebSocketServer,
    OnGatewayConnection,
    OnGatewayDisconnect,
    SubscribeMessage,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { ChatService } from './chat.service';
import { PrismaService } from '@/prisma/prisma.service';
import { isStaff } from '@/common/access/access';
import { resolveAuthUser } from '../auth/auth-user';

const MAX_CONTENT = 2000;

@WebSocketGateway({
    cors: {
        origin: ['http://localhost:3000', 'http://localhost:3001'],
        credentials: true,
    },
    namespace: '/notifications',
})
@Injectable()
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
    @WebSocketServer()
    server!: Server;

    private readonly logger = new Logger(ChatGateway.name);
    private userSockets = new Map<string, Set<string>>(); // userId -> Set of socketIds
    private supportSockets = new Set<string>(); // Set of socketIds of Admins/Employees

    constructor(
        private jwtService: JwtService,
        private configService: ConfigService,
        private chatService: ChatService,
        private prisma: PrismaService
    ) {}

    async handleConnection(client: Socket) {
        try {
            const token = client.handshake.auth?.token || client.handshake.headers?.authorization?.replace('Bearer ', '');
            if (!token) {
                this.logger.warn(`Chat client ${client.id} connected without token`);
                client.disconnect();
                return;
            }

            const payload = await this.jwtService.verifyAsync(token, { secret: jwtSecret() });
            // Same checks as HTTP requests: role and status come from the DB, not from the token.
            const user = await resolveAuthUser(this.prisma, payload);
            if (!user) {
                this.logger.warn(`Chat client ${client.id} refused (invalid, outdated or disabled account)`);
                client.disconnect();
                return;
            }
            const userId = user.id;
            const role = user.role;
            const name = await this.displayName(user);

            // Store user details in socket
            client.data = { userId, role, name };

            // Store socket connection
            if (!this.userSockets.has(userId)) {
                this.userSockets.set(userId, new Set());
            }
            this.userSockets.get(userId)!.add(client.id);

            // Join personal room
            client.join(`user:${userId}`);

            // If Admin or Employee, join support room
            if (isStaff(user)) {
                client.join('support_agents');
                this.supportSockets.add(client.id);
                this.logger.log(`Support agent connected: ${userId}`);
            } else {
                this.logger.log(`Customer connected: ${userId}`);
            }

            client.emit('connected', { userId, role, name });
        } catch (error: any) {
            this.logger.error(`Chat Connection error: ${error?.message || 'Unknown error'}`);
            client.disconnect();
        }
    }

    /** Name shown to the other side: customer / employee profile name, else account name, else email. */
    private async displayName(user: { id: string; role: string; name: string | null; email: string }) {
        if (user.role === 'CUSTOMER') {
            const c = await this.prisma.customer.findFirst({ where: { userId: user.id }, select: { fullName: true } });
            if (c?.fullName?.trim()) return c.fullName.trim();
        } else if (user.role === 'EMPLOYEE') {
            const e = await this.prisma.employee.findUnique({ where: { userId: user.id }, select: { fullName: true } });
            if (e?.fullName?.trim()) return e.fullName.trim();
        }
        return user.name?.trim() || user.email.split('@')[0];
    }

    handleDisconnect(client: Socket) {
        const userId = client.data?.userId;
        if (userId) {
            const sockets = this.userSockets.get(userId);
            if (sockets) {
                sockets.delete(client.id);
                if (sockets.size === 0) {
                    this.userSockets.delete(userId);
                }
            }
        }
        this.supportSockets.delete(client.id);
        this.logger.log(`Chat client disconnected: ${client.id}`);
    }

    /**
     * The chat is customer <-> support desk:
     * - a customer always writes to the support channel (receiverId is ignored and stored as null);
     * - staff (admin/employee) must name the customer account they answer, and only customer accounts.
     * Content must be a non-empty string of at most MAX_CONTENT characters.
     */
    @SubscribeMessage('send_message')
    async handleMessage(client: Socket, payload: { receiverId?: string; content: string }) {
        const { userId, name, role } = client.data ?? {};
        if (!userId) return;

        const fail = (message: string) => {
            client.emit('chat_error', { message });
            return { ok: false, message };
        };

        const content = typeof payload?.content === 'string' ? payload.content.trim() : '';
        if (!content) return fail('Nội dung tin nhắn không được để trống');
        if (content.length > MAX_CONTENT) return fail(`Tin nhắn tối đa ${MAX_CONTENT} ký tự`);

        let receiverId: string | null = null;
        if (role === 'ADMIN' || role === 'EMPLOYEE') {
            const target = typeof payload?.receiverId === 'string' ? payload.receiverId : '';
            if (!/^[a-f\d]{24}$/i.test(target)) return fail('Chọn khách hàng cần trả lời');
            const receiver = await this.prisma.user.findUnique({ where: { id: target }, select: { role: true } });
            if (receiver?.role !== 'CUSTOMER') return fail('Chỉ trả lời được tài khoản khách hàng');
            receiverId = target;
        }

        const message = await this.chatService.saveMessage({
            senderId: userId,
            senderName: name,
            senderRole: role,
            receiverId,
            content,
        });

        if (receiverId) {
            // Staff reply: to the customer, and to every agent so the desk sees the whole conversation.
            this.server.to(`user:${receiverId}`).to('support_agents').emit('receive_message', message);
        } else {
            // Customer -> support desk, echoed to the customer's own sockets.
            this.server.to('support_agents').to(`user:${userId}`).emit('receive_message', message);
        }
        return { ok: true, id: message.id };
    }
}
