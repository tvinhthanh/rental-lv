/**
 * Customer search without full scans.
 *
 * Prisma (MongoDB) turns `contains` into $regexMatch inside $expr, which never uses an index,
 * so searching 100k customers read every document (~1.2 s). Instead each customer stores
 * `searchTokens`: name words, phone and email, lower-cased and without Vietnamese accents.
 * A search matches when every typed word is the start of some token, which an anchored
 * regex can answer from the multikey index on `searchTokens`.
 */

/** Lower-case, strip accents (đ → d), keep letters, digits, @ . + - _. */
export function normalizeSearch(s: string): string {
    return s
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/đ/gi, 'd')
        .toLowerCase();
}

const words = (s: string) => normalizeSearch(s).split(/[^a-z0-9@.+_-]+/).filter(Boolean);

export function customerSearchTokens(c: { fullName?: string | null; phone?: string | null; email?: string | null }): string[] {
    const tokens = new Set<string>();
    for (const w of words(c.fullName ?? '')) tokens.add(w);

    const digits = (c.phone ?? '').replace(/\D/g, '');
    if (digits) {
        tokens.add(digits);
        // Match both 0912… and +84912… whichever way it was typed or stored.
        if (digits.startsWith('84')) tokens.add('0' + digits.slice(2));
        else if (digits.startsWith('0')) tokens.add('84' + digits.slice(1));
    }

    const email = normalizeSearch(c.email ?? '').trim();
    if (email) {
        tokens.add(email);
        const local = email.split('@')[0];
        if (local) tokens.add(local);
    }
    return [...tokens];
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&');

/** Raw MongoDB filter: every typed word must prefix-match a token. Null when nothing searchable was typed. */
export function customerSearchFilter(search: string): Record<string, unknown> | null {
    const parts = words(search).map((w) => (/^[+\d]/.test(w) ? w.replace(/\D/g, '') : w)).filter(Boolean).slice(0, 5);
    if (!parts.length) return null;
    return { $and: parts.map((w) => ({ searchTokens: { $regex: '^' + escapeRegex(w) } })) };
}
