import { HttpException } from '@nestjs/common';
import { GLOBAL_MAX_PAGE_SIZE, paginate, sanitizePaginationQuery } from '@/common/utils/pagination';
import { clientIp, RateLimitGuard, trustProxySetting } from '@/common/guards/rate-limit.guard';

describe('paginate', () => {
    it('clamps page ≥ 1 and 1 ≤ limit ≤ 100', () => {
        expect(paginate({ page: '0', limit: '100000' })).toEqual({ page: 1, limit: 100, skip: 0 });
        expect(paginate({ page: -3, limit: -1 })).toEqual({ page: 1, limit: 20, skip: 0 });
        expect(paginate({ page: 'abc', limit: 'x' })).toEqual({ page: 1, limit: 20, skip: 0 });
        expect(paginate({ page: '3', limit: '10' })).toEqual({ page: 3, limit: 10, skip: 20 });
        expect(paginate(undefined)).toEqual({ page: 1, limit: 20, skip: 0 });
        expect(paginate({ limit: 500 }, { max: 1000 })).toEqual({ page: 1, limit: 500, skip: 0 });
    });
});

describe('sanitizePaginationQuery (global)', () => {
    it('fixes page<1, drops limit<1, caps limit', () => {
        const q: any = { page: '0', limit: '100000', other: 'x' };
        sanitizePaginationQuery(q);
        expect(q).toEqual({ page: '1', limit: String(GLOBAL_MAX_PAGE_SIZE), other: 'x' });
        const q2: any = { page: '-5', limit: '0' };
        sanitizePaginationQuery(q2);
        expect(q2).toEqual({ page: '1' });
        const q3: any = { limit: '50' };
        sanitizePaginationQuery(q3);
        expect(q3).toEqual({ limit: '50' });
    });
});

describe('rate limit client IP', () => {
    it('trust proxy is off unless configured', () => {
        expect(trustProxySetting(undefined)).toBe(false);
        expect(trustProxySetting('false')).toBe(false);
        expect(trustProxySetting('1')).toBe(1);
        expect(trustProxySetting('true')).toBe(true);
        expect(trustProxySetting('loopback, 10.0.0.0/8')).toBe('loopback, 10.0.0.0/8');
    });

    it('uses req.ip (resolved by Express), never the raw X-Forwarded-For header', () => {
        const req = { ip: '1.2.3.4', headers: { 'x-forwarded-for': 'fake' }, socket: { remoteAddress: '1.2.3.4' } };
        expect(clientIp(req)).toBe('1.2.3.4');
    });

    function makeRedis() {
        const store = new Map<string, number>();
        return {
            status: 'ready',
            store,
            incr: jest.fn(async (k: string) => {
                store.set(k, (store.get(k) ?? 0) + 1);
                return store.get(k)!;
            }),
            expire: jest.fn(async () => 1),
            get: jest.fn(async (k: string) => (store.has(k) ? String(store.get(k)) : null)),
        };
    }
    function ctx(req: any, res: any) {
        return { getType: () => 'http', switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }) } as any;
    }

    it('same socket IP with different X-Forwarded-For values shares one counter', async () => {
        const redis = makeRedis();
        const guard = new RateLimitGuard({ getClient: () => redis } as any);
        for (let i = 0; i < 3; i++) {
            await guard.canActivate(ctx({ ip: '9.9.9.9', method: 'GET', originalUrl: '/api/x', headers: { 'x-forwarded-for': `fake-${i}` } }, {}));
        }
        expect(redis.store.get('rate-limit:ip:9.9.9.9')).toBe(3);
        expect([...redis.store.keys()].some((k) => k.includes('fake'))).toBe(false);
    });

    it('login: failed attempts per e-mail lead to 429; successes are not counted', async () => {
        const redis = makeRedis();
        const guard = new RateLimitGuard({ getClient: () => redis } as any);
        const { EventEmitter } = await import('events');
        const attempt = async (status: number, ip: string) => {
            const res: any = new EventEmitter();
            const req = { ip, method: 'POST', originalUrl: '/api/auth/login', body: { email: 'Victim@x.com' }, headers: {} };
            await guard.canActivate(ctx(req, res));
            res.statusCode = status;
            res.emit('finish');
            await new Promise((r) => setImmediate(r));
        };
        await attempt(200, '1.1.1.1');
        expect(redis.store.get('auth-fail:email:victim@x.com')).toBeUndefined();
        for (let i = 0; i < 10; i++) await attempt(401, `2.2.2.${i}`);
        await expect(attempt(401, '3.3.3.3')).rejects.toBeInstanceOf(HttpException);
    });
});
