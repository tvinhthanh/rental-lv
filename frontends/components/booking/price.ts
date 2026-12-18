/**
 * Daily rate a vehicle is advertised at: its own override rate when enabled, else its price list.
 * Same choice as the server (BookingService.quotePrice). Totals come from POST /bookings/quote.
 */
export function effectiveDailyRate(vehicle: any): number | null {
    if (!vehicle) return null;
    if (vehicle.overridePriceEnabled && Number(vehicle.overrideDailyRate) > 0) return Number(vehicle.overrideDailyRate);
    const rate = Number(vehicle.priceList?.dailyRate);
    return rate > 0 ? rate : null;
}
