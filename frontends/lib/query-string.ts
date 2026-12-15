/**
 * Build "?a=1&b=2" from a params object, skipping undefined / null / "" values.
 * `new URLSearchParams({ search: undefined })` serializes to "search=undefined",
 * which made list endpoints filter by the literal string "undefined".
 */
export function toQueryString(params?: Record<string, any> | null): string {
    if (!params) return "";
    const sp = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
        if (value === undefined || value === null || value === "") continue;
        sp.append(key, String(value));
    }
    const qs = sp.toString();
    return qs ? `?${qs}` : "";
}
