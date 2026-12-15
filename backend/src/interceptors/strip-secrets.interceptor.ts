import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { map } from 'rxjs/operators';

const SECRET_KEYS = new Set(['password']);

function strip(value: any, seen = new WeakSet<object>()): any {
    if (value === null || typeof value !== 'object' || value instanceof Date || Buffer.isBuffer(value)) return value;
    if (seen.has(value)) return value;
    seen.add(value);
    if (Array.isArray(value)) {
        for (const v of value) strip(v, seen);
        return value;
    }
    for (const key of Object.keys(value)) {
        if (SECRET_KEYS.has(key)) delete value[key];
        else strip(value[key], seen);
    }
    return value;
}

/**
 * Removes password hashes from every response. Many services return Prisma rows that
 * include `user` (or are users), which carried the bcrypt hash to the client.
 */
@Injectable()
export class StripSecretsInterceptor implements NestInterceptor {
    intercept(_ctx: ExecutionContext, next: CallHandler) {
        return next.handle().pipe(map((body) => strip(body)));
    }
}
