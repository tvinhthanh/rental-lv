/**
 * Ledger types:
 * - earn:   points for a paid booking. Written automatically when its invoice becomes PAID (and
 *           corrected / taken back by further `earn` rows on refund or cancellation), so the sum of
 *           a booking's earn rows is always what it has earned. Never more than that per booking.
 * - redeem: points spent (negative row), tied to a booking.
 * - adjust: manual correction by an admin (signed), always with a reason.
 */
export const LOYALTY_TYPES = ['earn', 'redeem', 'adjust'] as const;
