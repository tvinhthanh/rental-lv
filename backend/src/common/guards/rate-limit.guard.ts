import { Injectable, CanActivate, ExecutionContext, HttpException, HttpStatus } from '@nestjs/common';
import { RedisService } from '@/shared/redis/redis.service';

/**
 * Value for Express `trust proxy`, from the TRUST_PROXY env var. Default off: req.ip is the socket
 * address and a client-supplied X-Forwarded-For is ignored. "true" trusts every hop (only for a proxy
 * that strips/overwrites the header); a number trusts that many hops; anything else is passed through
 * as a list of trusted addresses/subnets (e.g. "loopback, 10.0.0.0/8").
 */
export function trustProxySetting(raw: string | undefined): boolean | number | string {
    const v = (raw ?? '').trim();
    if (!v || /^(false|0|no|off)$/i.test(v)) return false;
    if (/^(true|yes|on)$/i.test(v)) return true;
    if (/^\d+$/.test(v)) return Number(v);
    return v;
}

const intEnv = (name: string, def: number) => {
    const n = Number(process.env[name]);
    return Number.isFinite(n) && n > 0 ? Math.trunc(n) : def;
};

/** Credential endpoints: failed attempts are counted per IP and per e-mail. */
const CREDENTIAL_PATHS = [/\/auth\/login\/?$/, /\/auth\/forgot-password\/?$/];

/** Client address as Express resolved it under the `trust proxy` setting (never a raw header). */
export function clientIp(request: any): string {
    return request.ip || request.socket?.remoteAddress || 'unknown';
}

@Injectable()
export class RateLimitGuard implements CanActivate {
    /** All routes: requests per IP per window. */
    private readonly LIMIT = intEnv('RATE_LIMIT_MAX', 100);
    private readonly WINDOW_SIZE_IN_SECONDS = intEnv('RATE_LIMIT_WINDOW_SECONDS', 60);
    /**
     * Login / forgot-password: failed attempts (4xx) before 429, per e-mail (one account guessed)
     * and per IP (many accounts tried from one place; looser, offices share an address).
     */
    private readonly AUTH_FAIL_LIMIT = intEnv('AUTH_FAIL_LIMIT', 10);
    private readonly AUTH_FAIL_IP_LIMIT = intEnv('AUTH_FAIL_IP_LIMIT', 30);
    private readonly AUTH_FAIL_WINDOW_SECONDS = intEnv('AUTH_FAIL_WINDOW_SECONDS', 15 * 60);

    constructor(private readonly redisService: RedisService) {}

    private tooMany(seconds: number, message?: string) {
        return new HttpException(
            {
                statusCode: HttpStatus.TOO_MANY_REQUESTS,
                error: 'Too Many Requests',
                message: message ?? `Yêu cầu quá giới hạn. Vui lòng thử lại sau ${seconds} giây.`,
            },
            HttpStatus.TOO_MANY_REQUESTS
        );
    }

    async canActivate(context: ExecutionContext): Promise<boolean> {
        if (context.getType() !== 'http') return true;
        const request = context.switchToHttp().getRequest();
        const response = context.switchToHttp().getResponse();

        const ip = clientIp(request);
        const redis = this.redisService.getClient();

        // Safety Fallback: If Redis is offline or not ready, bypass rate limiting to prevent hanging the API
        if (!redis || redis.status !== 'ready') {
            return true;
        }

        const key = `rate-limit:ip:${ip}`;
        const currentCount = await redis.incr(key);
        if (currentCount === 1) {
            await redis.expire(key, this.WINDOW_SIZE_IN_SECONDS);
        }
        if (currentCount > this.LIMIT) throw this.tooMany(this.WINDOW_SIZE_IN_SECONDS);

        const path: string = request.originalUrl?.split('?')[0] ?? request.url ?? '';
        if (request.method === 'POST' && CREDENTIAL_PATHS.some((re) => re.test(path))) {
            await this.checkCredentialAttempts(redis, request, response, ip);
        }

        return true;
    }

    /**
     * Brute-force brake for credential endpoints: only failed attempts count (a 4xx response), so a
     * user who logs in successfully is never slowed down. Blocked once the e-mail reaches
     * AUTH_FAIL_LIMIT or the IP AUTH_FAIL_IP_LIMIT failures within the window.
     */
    private async checkCredentialAttempts(redis: any, request: any, response: any, ip: string) {
        const email = typeof request.body?.email === 'string' ? request.body.email.trim().toLowerCase() : '';
        const keys = [`auth-fail:ip:${ip}`, ...(email ? [`auth-fail:email:${email}`] : [])];
        const limits = [this.AUTH_FAIL_IP_LIMIT, this.AUTH_FAIL_LIMIT];
        const counts = await Promise.all(keys.map((k) => redis.get(k)));
        if (counts.some((c: string | null, i: number) => Number(c ?? 0) >= limits[i])) {
            const minutes = Math.ceil(this.AUTH_FAIL_WINDOW_SECONDS / 60);
            throw this.tooMany(this.AUTH_FAIL_WINDOW_SECONDS, `Bạn đã thử quá nhiều lần. Vui lòng thử lại sau ${minutes} phút.`);
        }
        response?.once?.('finish', () => {
            const status = Number(response.statusCode);
            if (status < 400 || status >= 500 || status === 429) return;
            for (const k of keys) {
                redis
                    .incr(k)
                    .then((n: number) => (n === 1 ? redis.expire(k, this.AUTH_FAIL_WINDOW_SECONDS) : undefined))
                    .catch(() => undefined);
            }
        });
    }
}
