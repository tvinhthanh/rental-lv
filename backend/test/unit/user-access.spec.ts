import { ForbiddenException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { UserService } from '@/modules/user/user.service';
import { CreateUserDto } from '@/modules/user/dto/create-user.dto';
import { UpdateRoleDto } from '@/modules/user/dto/update-role.dto';
import { UserQueryDto } from '@/modules/user/dto/user-query.dto';
import { AuditLogService } from '@/modules/audit-log/audit-log.service';
import { diffFields, redactSecrets } from '@/modules/audit-log/redact';
import { NotificationController } from '@/modules/notification/notification.controller';
import { NotificationService } from '@/modules/notification/notification.service';
import { ChatGateway } from '@/modules/chat/chat.gateway';
import { auditMock, createPrismaMock, oid, PrismaMock } from '../helpers/prisma-mock';

const errors = (cls: any, body: any) => validateSync(plainToInstance(cls, body)).map((e) => e.property);

describe('roles (audit item 5)', () => {
    it('DTOs accept exactly ADMIN / EMPLOYEE / CUSTOMER', () => {
        for (const role of ['ADMIN', 'EMPLOYEE', 'CUSTOMER']) {
            expect(errors(CreateUserDto, { email: 'x@example.test', password: '123456', role })).toEqual([]);
            expect(errors(UpdateRoleDto, { role })).toEqual([]);
            expect(errors(UserQueryDto, { role })).toEqual([]);
        }
        for (const role of ['STAFF', 'USER']) {
            expect(errors(CreateUserDto, { email: 'x@example.test', password: '123456', role })).toContain('role');
            expect(errors(UpdateRoleDto, { role })).toContain('role');
        }
    });

    describe('UserService', () => {
        let prisma: PrismaMock;
        let audit: any;
        let service: UserService;
        beforeEach(() => {
            prisma = createPrismaMock();
            audit = auditMock();
            service = new UserService(prisma, audit);
            prisma.user.create.mockImplementation(async ({ data }: any) => ({ id: 'u1', isActive: true, ...data }));
        });

        it('creating an EMPLOYEE also creates the ACTIVE employee profile login needs', async () => {
            await service.create({ email: 'e@example.test', password: '123456', name: 'E', role: 'EMPLOYEE' }, 'admin');
            expect(prisma.employee.create).toHaveBeenCalledWith({ data: { userId: 'u1', fullName: 'E', email: 'e@example.test', status: 'ACTIVE' } });
            expect(prisma.customer.create).not.toHaveBeenCalled();
        });

        it('creating a CUSTOMER creates the customer profile; the audit entry has no password hash', async () => {
            await service.create({ email: 'c@example.test', password: '123456', name: 'C', phone: '0900000000' }, 'admin');
            expect(prisma.customer.create.mock.calls[0][0].data).toMatchObject({ userId: 'u1', fullName: 'C', phone: '0900000000', email: 'c@example.test' });
            const meta = audit.log.mock.calls[0][4];
            expect(meta).toEqual({ email: 'c@example.test', name: 'C', role: 'CUSTOMER', isActive: true });
        });

        it('leaving EMPLOYEE locks the employee profile; becoming EMPLOYEE re-activates it', async () => {
            prisma.user.findUnique.mockResolvedValue({ id: 'u2', email: 'e@example.test', name: 'E', role: 'EMPLOYEE', isActive: true });
            prisma.user.update.mockImplementation(async ({ data }: any) => ({ id: 'u2', email: 'e@example.test', name: 'E', ...data }));
            prisma.customer.findFirst.mockResolvedValue({ id: 'c2' });
            await service.updateRole('u2', { role: 'CUSTOMER' }, 'admin');
            expect(prisma.employee.updateMany).toHaveBeenCalledWith({ where: { userId: 'u2' }, data: { status: 'INACTIVE' } });

            prisma.user.findUnique.mockResolvedValue({ id: 'u2', email: 'e@example.test', name: 'E', role: 'CUSTOMER', isActive: true });
            prisma.employee.findUnique.mockResolvedValue({ id: 'emp', status: 'INACTIVE' });
            await service.update('u2', { role: 'EMPLOYEE' }, 'admin');
            expect(prisma.employee.update).toHaveBeenCalledWith({ where: { id: 'emp' }, data: { status: 'ACTIVE' } });
        });

        it('an admin cannot change their own role or deactivate themselves', async () => {
            prisma.user.findUnique.mockResolvedValue({ id: 'a1', email: 'a@x', role: 'ADMIN', isActive: true });
            await expect(service.update('a1', { role: 'CUSTOMER' }, 'a1')).rejects.toThrow(ForbiddenException);
            await expect(service.update('a1', { isActive: false }, 'a1')).rejects.toThrow(ForbiddenException);
        });

        it('update logs only the changed fields, never password hashes', async () => {
            prisma.user.findUnique.mockResolvedValue({ id: 'u3', email: 'u@x', name: 'Old', role: 'CUSTOMER', isActive: true, password: 'old-hash' });
            prisma.user.update.mockImplementation(async ({ data }: any) => ({ id: 'u3', email: 'u@x', name: 'New', role: 'CUSTOMER', isActive: true, password: data.password }));
            await service.update('u3', { name: 'New', password: 'new-secret' }, 'admin');
            const meta = JSON.stringify(audit.log.mock.calls[0][4]);
            expect(meta).toContain('"name":{"from":"Old","to":"New"}');
            expect(meta).not.toContain('old-hash');
            expect(meta).not.toContain('$2');
            expect(meta).not.toContain('new-secret');
        });
    });
});

describe('audit log never stores secrets (audit item 20)', () => {
    it('redactSecrets removes password hashes, plain passwords and tokens at any depth, without mutating', () => {
        const input = { before: { password: '$2a$10$x', name: 'a' }, body: { oldPassword: 'p1', newPassword: 'p2', token: 't' }, list: [{ accessToken: 'z' }] };
        const out = redactSecrets(input);
        expect(JSON.stringify(out)).not.toMatch(/\$2a|p1|p2|"t"|"z"/);
        expect(input.before.password).toBe('$2a$10$x');
        expect(out.before.name).toBe('a');
    });

    it('diffFields reports a password change without values', () => {
        expect(diffFields({ password: 'h1', name: 'a' }, { password: 'h2', name: 'a' })).toEqual({ password: { from: '[REDACTED]', to: '[REDACTED]' } });
    });

    it('AuditLogService.log redacts metadata (also the request bodies the interceptor sends)', async () => {
        const prisma = createPrismaMock();
        await new AuditLogService(prisma).log('u', 'PATCH', 'users', 'id', { body: { oldPassword: 'p1', newPassword: 'p2' }, user: { password: 'h' } });
        const stored = JSON.stringify(prisma.auditLog.create.mock.calls[0][0].data.metadata);
        expect(stored).not.toMatch(/p1|p2|"h"/);
    });
});

describe('notifications (audit item 14)', () => {
    let prisma: PrismaMock;
    let service: NotificationService;
    let controller: NotificationController;
    const employee = { id: 'emp', email: 'e', role: 'EMPLOYEE' };
    const admin = { id: 'adm', email: 'a', role: 'ADMIN' };
    beforeEach(() => {
        prisma = createPrismaMock();
        service = new NotificationService(prisma, auditMock(), { emitToUser: jest.fn() } as any);
        controller = new NotificationController(service);
        prisma.notification.findUnique.mockResolvedValue({ id: 'n1', userId: 'someone-else', status: 'UNREAD' });
    });

    it("an employee's list is always their own; an admin may ask for another user", async () => {
        await controller.list({ userId: 'adm' } as any, employee);
        expect(prisma.notification.findMany.mock.calls[0][0].where).toEqual({ userId: 'emp' });
        await controller.list({ userId: 'someone' } as any, admin);
        expect(prisma.notification.findMany.mock.calls[1][0].where).toEqual({ userId: 'someone' });
    });

    it("an employee cannot read, change or delete someone else's notification; the admin can", async () => {
        await expect(controller.detail('n1', employee)).rejects.toThrow(ForbiddenException);
        await expect(controller.delete('n1', employee)).rejects.toThrow(ForbiddenException);
        await expect(controller.update('n1', { status: 'READ' }, employee)).rejects.toThrow(ForbiddenException);
        expect(prisma.notification.delete).not.toHaveBeenCalled();
        await controller.delete('n1', admin);
        expect(prisma.notification.delete).toHaveBeenCalled();
    });
});

describe('chat (audit item 6)', () => {
    let prisma: PrismaMock;
    let chat: { saveMessage: jest.Mock };
    let gateway: ChatGateway;
    let emitted: Array<{ rooms: string[]; event: string; data: any }>;
    let client: any;

    beforeEach(() => {
        prisma = createPrismaMock();
        chat = { saveMessage: jest.fn(async (m: any) => ({ id: 'm1', ...m })) };
        gateway = new ChatGateway({ verifyAsync: jest.fn(async () => ({ sub: 'cust-user' })) } as any, {} as any, chat as any, prisma);
        emitted = [];
        const to = (rooms: string[]): any => ({ to: (r: string) => to([...rooms, r]), emit: (event: string, data: any) => emitted.push({ rooms, event, data }) });
        gateway.server = { to: (r: string) => to([r]) } as any;
        client = { id: 's1', data: {}, handshake: { auth: { token: 't' }, headers: {} }, join: jest.fn(), emit: jest.fn(), disconnect: jest.fn() };
    });

    it('the sender name comes from the customer profile, the role from the DB', async () => {
        process.env.JWT_SECRET ||= 'test-secret-for-unit-tests-only-0123456789';
        prisma.user.findUnique.mockResolvedValue({ id: 'cust-user', email: 'k@example.test', role: 'CUSTOMER', isActive: true, name: null });
        prisma.customer.findFirst.mockResolvedValue({ fullName: 'Nguyễn Văn A' });
        await gateway.handleConnection(client);
        expect(client.data).toEqual({ userId: 'cust-user', role: 'CUSTOMER', name: 'Nguyễn Văn A' });
        expect(client.join).not.toHaveBeenCalledWith('support_agents');
    });

    it('a disabled account cannot connect', async () => {
        prisma.user.findUnique.mockResolvedValue({ id: 'cust-user', role: 'CUSTOMER', isActive: false });
        await gateway.handleConnection(client);
        expect(client.disconnect).toHaveBeenCalled();
    });

    it('a customer cannot DM another account: receiverId is dropped, the message goes to support', async () => {
        client.data = { userId: 'cust-user', role: 'CUSTOMER', name: 'A' };
        await gateway.handleMessage(client, { receiverId: oid(9), content: ' hello ' });
        expect(chat.saveMessage).toHaveBeenCalledWith(expect.objectContaining({ receiverId: null, content: 'hello', senderName: 'A' }));
        expect(emitted[0].rooms).toEqual(['support_agents', 'user:cust-user']);
        expect(emitted[0].rooms).not.toContain(`user:${oid(9)}`);
    });

    it('staff may only answer customer accounts', async () => {
        client.data = { userId: 'emp-user', role: 'EMPLOYEE', name: 'NV' };
        prisma.user.findUnique.mockResolvedValue({ role: 'ADMIN' });
        await expect(gateway.handleMessage(client, { receiverId: oid(1), content: 'x' })).resolves.toMatchObject({ ok: false });
        await expect(gateway.handleMessage(client, { content: 'x' })).resolves.toMatchObject({ ok: false });
        expect(chat.saveMessage).not.toHaveBeenCalled();

        prisma.user.findUnique.mockResolvedValue({ role: 'CUSTOMER' });
        await gateway.handleMessage(client, { receiverId: oid(1), content: 'xin chào' });
        expect(chat.saveMessage).toHaveBeenCalledWith(expect.objectContaining({ receiverId: oid(1) }));
        expect(emitted[0].rooms).toEqual([`user:${oid(1)}`, 'support_agents']);
    });

    it('content must be a non-empty string of at most 2000 characters', async () => {
        client.data = { userId: 'cust-user', role: 'CUSTOMER', name: 'A' };
        for (const content of ['', '   ', 'x'.repeat(2001), { $gt: '' }, 42] as any[]) {
            await expect(gateway.handleMessage(client, { content })).resolves.toMatchObject({ ok: false });
        }
        expect(chat.saveMessage).not.toHaveBeenCalled();
        expect(client.emit).toHaveBeenCalledWith('chat_error', expect.any(Object));
    });
});
