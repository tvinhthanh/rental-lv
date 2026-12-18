import { BadRequestException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { AuthService, hashResetToken } from '@/modules/auth/auth.service';
import { passwordVersion } from '@/modules/auth/auth-user';
import { auditMock, createPrismaMock, PrismaMock } from '../helpers/prisma-mock';

describe('AuthService password reset', () => {
    let prisma: PrismaMock;
    let users: { findByEmail: jest.Mock; updateLastLogin: jest.Mock };
    let email: { sendPasswordResetEmail: jest.Mock };
    let jwt: { signAsync: jest.Mock };
    let service: AuthService;
    const user = { id: 'u1', email: 'someone@example.test', isActive: true, role: 'CUSTOMER', password: 'old-hash' };

    beforeAll(() => { process.env.JWT_SECRET ||= 'test-secret-for-unit-tests-only-0123456789'; });
    beforeEach(() => {
        prisma = createPrismaMock();
        users = { findByEmail: jest.fn(async (e: string) => (e === user.email ? user : null)), updateLastLogin: jest.fn() };
        email = { sendPasswordResetEmail: jest.fn(async () => true) };
        jwt = { signAsync: jest.fn(async () => 'signed') };
        service = new AuthService(jwt as any, users as any, auditMock(), prisma, email as any);
    });

    it('known email: stores only the hash of a fresh 1-hour token and emails the link with the raw token', async () => {
        const res = await service.forgotPassword({ email: user.email });
        expect(res.success).toBe(true);

        const created = prisma.passwordResetToken.create.mock.calls[0][0].data;
        expect(created.userId).toBe('u1');
        const [to, link] = email.sendPasswordResetEmail.mock.calls[0];
        expect(to).toBe(user.email);
        const raw = new URL(link).searchParams.get('token')!;
        expect(raw).toMatch(/^[a-f0-9]{64}$/);
        expect(created.token).toBe(hashResetToken(raw));
        expect(created.token).not.toBe(raw);
        const ttl = created.expiresAt.getTime() - Date.now();
        expect(ttl).toBeGreaterThan(59 * 60_000);
        expect(ttl).toBeLessThanOrEqual(60 * 60_000);
        expect(prisma.passwordResetToken.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u1' } });
    });

    it('unknown email: same answer, nothing stored or sent', async () => {
        const known = await service.forgotPassword({ email: user.email });
        const unknown = await service.forgotPassword({ email: 'nobody@example.test' });
        expect(unknown).toEqual(known);
        expect(prisma.passwordResetToken.create).toHaveBeenCalledTimes(1);
        expect(email.sendPasswordResetEmail).toHaveBeenCalledTimes(1);
    });

    it('a second request within a minute sends nothing more (no mailbox flooding)', async () => {
        prisma.passwordResetToken.findFirst.mockResolvedValue({ id: 'recent' });
        await service.forgotPassword({ email: user.email });
        expect(email.sendPasswordResetEmail).not.toHaveBeenCalled();
    });

    it('a valid token sets the new password once; the token cannot be reused', async () => {
        const raw = 'a'.repeat(64);
        prisma.passwordResetToken.findFirst.mockResolvedValueOnce({ id: 't1', userId: 'u1', token: hashResetToken(raw), expiresAt: new Date(Date.now() + 60_000) });
        prisma.user.findUnique.mockResolvedValue(user);
        await expect(service.resetPassword({ token: raw, newPassword: 'new-pass-1' })).resolves.toMatchObject({ success: true });

        const { password } = prisma.user.update.mock.calls[0][0].data;
        expect(await bcrypt.compare('new-pass-1', password)).toBe(true);
        expect(prisma.passwordResetToken.deleteMany).toHaveBeenCalledWith({ where: { id: 't1', token: hashResetToken(raw) } });

        // Reused (row gone) or raced (delete lost): refused.
        prisma.passwordResetToken.findFirst.mockResolvedValueOnce(null);
        await expect(service.resetPassword({ token: raw, newPassword: 'x-123456' })).rejects.toThrow(BadRequestException);
        prisma.passwordResetToken.findFirst.mockResolvedValueOnce({ id: 't1', userId: 'u1', expiresAt: new Date(Date.now() + 60_000) });
        prisma.passwordResetToken.deleteMany.mockResolvedValueOnce({ count: 0 });
        await expect(service.resetPassword({ token: raw, newPassword: 'x-123456' })).rejects.toThrow(BadRequestException);
        expect(prisma.user.update).toHaveBeenCalledTimes(1);
    });

    it('an expired token is refused (and consumed)', async () => {
        prisma.passwordResetToken.findFirst.mockResolvedValue({ id: 't1', userId: 'u1', expiresAt: new Date(Date.now() - 1) });
        await expect(service.resetPassword({ token: 'x', newPassword: 'new-pass-1' })).rejects.toThrow(BadRequestException);
        expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('access tokens carry the password version, so a password change invalidates them', async () => {
        const hash = await bcrypt.hash('pw-123456', 4);
        users.findByEmail.mockResolvedValue({ ...user, password: hash });
        await service.login({ email: user.email, password: 'pw-123456' });
        expect(jwt.signAsync.mock.calls[0][0]).toMatchObject({ sub: 'u1', pv: passwordVersion(hash) });
        expect(passwordVersion(hash)).not.toBe(passwordVersion('another-hash'));
    });
});
