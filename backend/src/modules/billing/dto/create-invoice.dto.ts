import { IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';

/**
 * Amounts are taken from the booking on the server. Only an extra discount, the VAT rate
 * and how much of the deposit to apply can be chosen. Legacy fields are accepted and ignored.
 */
export class CreateInvoiceDto {
    @IsString()
    bookingId!: string;

    /** Ignored: the customer is the booking's customer. */
    @IsOptional()
    @IsString()
    customerId?: string;

    /** Ignored: the subtotal is the booking's base amount. */
    @IsOptional()
    @IsNumber()
    baseAmount?: number;

    /** Ignored: surcharges are added through /billing/surcharges. */
    @IsOptional()
    @IsNumber()
    surchargeTotal?: number;

    /** Extra discount on top of the booking's own discount. */
    @IsOptional()
    @IsNumber()
    @Min(0)
    discountTotal?: number;

    @IsOptional()
    @IsNumber()
    @Min(0)
    depositApplied?: number;

    @IsOptional()
    @IsNumber()
    @Min(0)
    @Max(100)
    vatPercent?: number;

    /** Ignored: computed. */
    @IsOptional()
    @IsNumber()
    totalAmount?: number;
}
