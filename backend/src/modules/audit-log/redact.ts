/**
 * Keys whose values must never be written to the audit log: password hashes, plain passwords from
 * request bodies (change/reset password) and tokens (password reset links, access tokens).
 */
const SECRET_KEY = /^(password|oldpassword|newpassword|confirmpassword|currentpassword|passwordhash|token|resettoken|accesstoken|refreshtoken|secret|apikey)$/i;

export const REDACTED = '[REDACTED]';

export const isSecretKey = (key: string) => SECRET_KEY.test(key);

/**
 * Deep copy of `value` with every secret key replaced by REDACTED. Never mutates the input (the
 * same object is often returned to the client afterwards). Dates are kept, cycles are cut.
 */
export function redactSecrets<T>(value: T, seen = new WeakSet<object>()): T {
    if (value === null || typeof value !== 'object') return value;
    if (value instanceof Date) return value;
    if (Buffer.isBuffer(value)) return '[binary]' as any;
    if (seen.has(value as any)) return '[circular]' as any;
    seen.add(value as any);
    if (Array.isArray(value)) return value.map((v) => redactSecrets(v, seen)) as any;
    const out: Record<string, any> = {};
    for (const [key, v] of Object.entries(value as any)) {
        out[key] = isSecretKey(key) ? REDACTED : redactSecrets(v, seen);
    }
    return out as T;
}

/**
 * The fields that changed between two versions of a record, as { field: { from, to } }.
 * Secret fields are reported as changed without their values; `updatedAt` is ignored.
 */
export function diffFields(before: Record<string, any>, after: Record<string, any>) {
    const changes: Record<string, { from: any; to: any }> = {};
    for (const key of new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])) {
        if (key === 'updatedAt') continue;
        const a = before?.[key];
        const b = after?.[key];
        const same = a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : JSON.stringify(a) === JSON.stringify(b);
        if (same) continue;
        changes[key] = isSecretKey(key) ? { from: REDACTED, to: REDACTED } : { from: a, to: b };
    }
    return changes;
}
