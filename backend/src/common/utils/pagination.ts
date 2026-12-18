/** Largest page size a list endpoint returns unless it opts into more. */
export const MAX_PAGE_SIZE = 100;
/**
 * Hard ceiling applied to every request by sanitizePaginationQuery (main.ts). Some admin screens
 * still ask for limit=1000 to fill dropdowns/modals, so the global cap is looser than MAX_PAGE_SIZE;
 * public list endpoints call paginate() and are held to MAX_PAGE_SIZE.
 */
export const GLOBAL_MAX_PAGE_SIZE = 1000;

function toInt(v: unknown): number | null {
    if (v === undefined || v === null || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? Math.trunc(n) : null;
}

/** page ≥ 1, 1 ≤ limit ≤ max (default 100); missing/invalid values fall back to page 1 / defaultLimit. */
export function paginate(
    query: { page?: unknown; limit?: unknown } | undefined,
    opts: { defaultLimit?: number; max?: number } = {},
) {
    const max = opts.max ?? MAX_PAGE_SIZE;
    const defaultLimit = Math.min(opts.defaultLimit ?? 20, max);
    const p = toInt(query?.page);
    const l = toInt(query?.limit);
    const page = p && p > 0 ? p : 1;
    const limit = l && l > 0 ? Math.min(l, max) : defaultLimit;
    return { page, limit, skip: (page - 1) * limit };
}

/**
 * Global guard rail for `?page=&limit=` on every route (registered in main.ts): a page below 1 or a
 * non-number becomes 1 (it used to reach Prisma as a negative skip → 500), a limit below 1 is dropped
 * (the endpoint's default applies) and a limit above GLOBAL_MAX_PAGE_SIZE is cut to it.
 */
export function sanitizePaginationQuery(query: Record<string, any> | undefined) {
    if (!query || typeof query !== 'object') return;
    if ('page' in query) {
        const p = toInt(Array.isArray(query.page) ? query.page[0] : query.page);
        query.page = String(p && p > 0 ? p : 1);
    }
    if ('limit' in query) {
        const l = toInt(Array.isArray(query.limit) ? query.limit[0] : query.limit);
        if (!l || l < 1) delete query.limit;
        else query.limit = String(Math.min(l, GLOBAL_MAX_PAGE_SIZE));
    }
}
