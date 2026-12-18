import { IsNotEmpty, IsOptional, IsString, IsNumber, IsDateString, IsIn, Max, Min } from 'class-validator';
import { PRICING_RULE_TYPES } from '../../booking/booking-pricing';

/** A surcharge per rental day: percent of the day's rate and/or a fixed amount. */
export const MAX_RULE_PERCENT = 100;
export const MAX_RULE_AMOUNT = 100_000_000;

export class CreatePricingRuleDto {
    @IsNotEmpty()
    @IsString()
    categoryId!: string;

    @IsNotEmpty()
    @IsString()
    name!: string;

    /** weekend: Saturdays/Sundays (optionally within dates); holiday: needs both dates; seasonal: at least one date. */
    @IsNotEmpty()
    @IsIn(PRICING_RULE_TYPES)
    type!: string;

    @IsOptional()
    @IsNumber()
    @Min(0)
    @Max(MAX_RULE_PERCENT)
    percent?: number;

    @IsOptional()
    @IsNumber()
    @Min(0)
    @Max(MAX_RULE_AMOUNT)
    amount?: number;

    @IsOptional()
    @IsDateString()
    startDate?: string;

    @IsOptional()
    @IsDateString()
    endDate?: string;
}
