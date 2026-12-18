import { JwtStrategy } from '@/modules/auth/strategies/jwt.strategy';
import { createPrismaMock, PrismaMock } from '../helpers/prisma-mock';

describe('JwtStrategy.validate', () => {
    let prisma: PrismaMock;
    let strategy: JwtStrategy;
    beforeAll(() => { process.env.JWT_SECRET ||= 'test-secret-for-unit-tests-only-0123456789'; });
    beforeEach(() => {
        prisma = createPrismaMock();
        strategy = new JwtStrategy(prisma);
    });
    const payload = { sub: 'u1', email: 'e@x', role: 'EMPLOYEE' };

    it('an employee with an ACTIVE profile passes', async () => {
        prisma.user.findUnique.mockResolvedValue({ id: 'u1', email: 'e@x', role: 'EMPLOYEE', isActive: true });
        prisma.employee.count.mockResolvedValue(1);
        await expect(strategy.validate(payload)).resolves.toEqual({ id: 'u1', email: 'e@x', role: 'EMPLOYEE' });
        expect(prisma.employee.count).toHaveBeenCalledWith({ where: { userId: 'u1', status: 'ACTIVE' } });
    });

    it('an employee who left or whose profile was deleted is rejected', async () => {
        prisma.user.findUnique.mockResolvedValue({ id: 'u1', email: 'e@x', role: 'EMPLOYEE', isActive: true });
        prisma.employee.count.mockResolvedValue(0);
        await expect(strategy.validate(payload)).resolves.toBeNull();
    });

    it('a deactivated user is rejected', async () => {
        prisma.user.findUnique.mockResolvedValue({ id: 'u1', role: 'CUSTOMER', isActive: false });
        await expect(strategy.validate(payload)).resolves.toBeNull();
    });

    it('customers and admins need no employee profile', async () => {
        prisma.user.findUnique.mockResolvedValue({ id: 'u1', email: 'e@x', role: 'ADMIN', isActive: true });
        await expect(strategy.validate(payload)).resolves.toMatchObject({ role: 'ADMIN' });
        expect(prisma.employee.count).not.toHaveBeenCalled();
    });

    it('typed tokens (password reset) never authenticate', async () => {
        await expect(strategy.validate({ ...payload, type: 'reset' })).resolves.toBeNull();
    });
});
