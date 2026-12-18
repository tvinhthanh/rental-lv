/**
 * Rental price, day by day. Pure functions so the booking service, the quote endpoint and the
 * tests all use the same formula.
 *
 * - The rental is cut into 24 h slots from the pickup time. Each slot is priced by the Vietnam
 *   calendar day it starts on: holiday → holidayRate, Saturday/Sunday → weekendRate, else dailyRate
 *   (a missing special rate falls back to dailyRate). A vehicle with its own override rate uses
 *   that rate for every day.
 * - A last slot shorter than 24 h costs hours × hourlyRate when the price list has one, never more
 *   than the full day; without an hourly rate it is a full day (as before).
 * - Then at most one pricing rule (surcharge) per day: holiday rules before seasonal before weekend,
 *   a rule for this vehicle before one for its category before a global one, then the larger one.
 *   A day is a holiday when any holiday rule covers it, whatever its scope (the holiday calendar),
 *   but only rules that apply to the vehicle add a surcharge.
 */

/** Vietnam has one time zone and no daylight saving: UTC+7 all year. */
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
export const DAY_MS = 24 * HOUR_MS;

export const PRICING_RULE_TYPES = ['weekend', 'holiday', 'seasonal'] as const;
export type PricingRuleType = (typeof PRICING_RULE_TYPES)[number];

export interface RateCard {
    dailyRate: number;
    weekendRate?: number | null;
    hourlyRate?: number | null;
    holidayRate?: number | null;
}

export interface PricingRuleLike {
    id: string;
    name?: string | null;
    type: string;
    percent?: number | null;
    amount?: number | null;
    startDate?: Date | null;
    endDate?: Date | null;
    vehicleId?: string | null;
    categoryId?: string | null;
}

export type DayKind = 'weekday' | 'weekend' | 'holiday';

export interface PriceLine {
    /** Vietnam calendar day the slot starts on (YYYY-MM-DD). */
    date: string;
    kind: DayKind;
    /** Hours charged by the hour (partial last slot), otherwise undefined. */
    hours?: number;
    rate: number;
    surcharge: number;
    ruleId?: string;
    ruleName?: string;
    amount: number;
}

export interface PriceQuote {
    /** Number of slots charged (a partial one counts as one). */
    days: number;
    baseAmount: number;
    lines: PriceLine[];
}

/** Calendar day (YYYY-MM-DD) of an instant in Asia/Ho_Chi_Minh. */
export function vnDay(d: Date) {
    return new Date(d.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);
}

const positive = (n: number | null | undefined): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;

function isWeekend(day: string) {
    const dow = new Date(`${day}T00:00:00Z`).getUTCDay();
    return dow === 0 || dow === 6;
}

/** Inclusive range of calendar days; an open end is unbounded. */
function inRange(day: string, start?: Date | null, end?: Date | null) {
    if (start && day < vnDay(start)) return false;
    if (end && day > vnDay(end)) return false;
    return true;
}

/** Holiday and seasonal rules need dates to mean anything; holiday needs both. */
function ruleCoversDay(rule: PricingRuleLike, day: string, weekend: boolean) {
    switch (rule.type) {
        case 'holiday':
            return !!rule.startDate && !!rule.endDate && inRange(day, rule.startDate, rule.endDate);
        case 'seasonal':
            return (!!rule.startDate || !!rule.endDate) && inRange(day, rule.startDate, rule.endDate);
        case 'weekend':
            return weekend && inRange(day, rule.startDate, rule.endDate);
        default:
            return false;
    }
}

const TYPE_RANK: Record<string, number> = { holiday: 0, seasonal: 1, weekend: 2 };

function scopeRank(rule: PricingRuleLike, vehicleId: string, categoryId?: string | null) {
    if (rule.vehicleId) return rule.vehicleId === vehicleId ? 0 : -1;
    if (rule.categoryId) return rule.categoryId === categoryId ? 1 : -1;
    return 2;
}

function surchargeOf(rule: PricingRuleLike, dayAmount: number) {
    const pct = positive(rule.percent) ? (dayAmount * rule.percent) / 100 : 0;
    const fixed = positive(rule.amount) ? rule.amount : 0;
    return Math.round(pct + fixed);
}

export function priceRental(
    card: RateCard,
    rules: PricingRuleLike[],
    pickup: Date,
    rt: Date,
    vehicle: { id: string; categoryId?: string | null },
    useSpecialRates = true,
): PriceQuote {
    const ms = rt.getTime() - pickup.getTime();
    if (!(ms > 0)) return { days: 0, baseAmount: 0, lines: [] };

    const fullDays = Math.floor(ms / DAY_MS);
    const remainder = ms - fullDays * DAY_MS;
    const slots = fullDays + (remainder > 0 ? 1 : 0);

    const applicable = rules.filter((r) => scopeRank(r, vehicle.id, vehicle.categoryId) >= 0);
    const holidayCalendar = rules.filter((r) => r.type === 'holiday');

    const lines: PriceLine[] = [];
    for (let i = 0; i < slots; i++) {
        const date = vnDay(new Date(pickup.getTime() + i * DAY_MS));
        const weekend = isWeekend(date);
        const holiday = holidayCalendar.some((r) => ruleCoversDay(r, date, weekend));
        const kind: DayKind = holiday ? 'holiday' : weekend ? 'weekend' : 'weekday';

        let rate = card.dailyRate;
        if (useSpecialRates) {
            if (kind === 'holiday' && positive(card.holidayRate)) rate = card.holidayRate;
            else if (kind === 'weekend' && positive(card.weekendRate)) rate = card.weekendRate;
        }

        let dayAmount = rate;
        let hours: number | undefined;
        const partial = i === slots - 1 && remainder > 0;
        if (partial && useSpecialRates && positive(card.hourlyRate)) {
            const h = Math.ceil(remainder / HOUR_MS);
            if (h * card.hourlyRate < rate) {
                hours = h;
                dayAmount = h * card.hourlyRate;
            }
        }

        const best = applicable
            .filter((r) => ruleCoversDay(r, date, weekend))
            .map((r) => ({ r, s: surchargeOf(r, dayAmount) }))
            .sort((a, b) =>
                (TYPE_RANK[a.r.type] - TYPE_RANK[b.r.type])
                || (scopeRank(a.r, vehicle.id, vehicle.categoryId) - scopeRank(b.r, vehicle.id, vehicle.categoryId))
                || (b.s - a.s))[0];

        const surcharge = best?.s ?? 0;
        lines.push({
            date, kind, hours, rate: hours ? card.hourlyRate! : rate, surcharge,
            ruleId: best?.r.id, ruleName: best?.r.name ?? undefined,
            amount: dayAmount + surcharge,
        });
    }

    const baseAmount = Math.round(lines.reduce((sum, l) => sum + l.amount, 0));
    return { days: slots, baseAmount, lines };
}
