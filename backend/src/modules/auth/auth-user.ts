import { createHmac } from 'crypto';
import { jwtSecret } from '@/common/auth/jwt-secret';

/** Minimal Prisma surface needed here (PrismaService or a mock). */
interface PrismaLike {
    user: { findUnique(args: any): Promise<any> };
    employee: { count(args: any): Promise<number> };
}

export interface AccessTokenPayload {
    sub: string;
    email?: string;
    role?: string;
    /** Password version: changes whenever the password hash changes (see passwordVersion). */
    pv?: string;
    /** Set on special-purpose tokens (e.g. password reset); those never authenticate requests. */
    type?: string;
}

/**
 * Short keyed fingerprint of the stored password hash, carried in every access token.
 * Changing or resetting the password changes it, so tokens issued before stop working.
 * Keyed with the JWT secret so the token reveals nothing about the hash.
 */
export function passwordVersion(passwordHash: string): string {
    return createHmac('sha256', jwtSecret()).update(passwordHash ?? '').digest('base64url').slice(0, 16);
}

/**
 * The user a token stands for, re-read from the DB on every request / socket connection (rights come
 * from the DB, not from the token). Null when the token must be refused:
 * - typed tokens (password reset) are not access tokens;
 * - unknown or deactivated user;
 * - password changed since the token was issued (pv mismatch). Tokens without `pv` were issued before
 *   this check existed and expire on their own (JWT_EXPIRES_IN);
 * - an EMPLOYEE without an ACTIVE Employee profile (left or profile deleted).
 */
export async function resolveAuthUser(prisma: PrismaLike, payload: AccessTokenPayload) {
    if (!payload || payload.type) return null;
    const userId = payload.sub;
    if (!userId) return null;

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.isActive) return null;

    if (payload.pv !== undefined && payload.pv !== passwordVersion(user.password)) return null;

    if (user.role === 'EMPLOYEE') {
        const active = await prisma.employee.count({ where: { userId: user.id, status: 'ACTIVE' } });
        if (!active) return null;
    }

    return user as { id: string; email: string; role: string; name: string | null; password: string };
}
