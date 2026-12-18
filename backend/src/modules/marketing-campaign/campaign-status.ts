/**
 * Lifecycle: DRAFT / SCHEDULED (editable, runnable) -> RUNNING -> COMPLETED, or FAILED;
 * CANCELLED is set by an admin and never runs.
 */
export const CAMPAIGN_STATUSES = ['DRAFT', 'SCHEDULED', 'RUNNING', 'COMPLETED', 'FAILED', 'CANCELLED'] as const;
/** Statuses an admin may set by hand. */
export const SETTABLE_STATUSES = ['DRAFT', 'SCHEDULED', 'CANCELLED'] as const;
