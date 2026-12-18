import { IsOptional, IsString, IsNumber, IsDateString, IsIn, Max, Min } from 'class-validator';
import { PRICING_RULE_TYPES } from '../../booking/booking-pricing';
import { MAX_RULE_AMOUNT, MAX_RULE_PERCENT } from './create-pricing-rule.dto';

/** null clears percent, amount or a date (the result is checked again as a whole). */
export class UpdatePricingRuleDto {
    @IsOptional()
    @IsString()
    categoryId?: string;

    @IsOptional()
    @IsString()
    name?: string;

    @IsOptional()
    @IsIn(PRICING_RULE_TYPES)
    type?: string;

    @IsOptional()
    @IsNumber()
    @Min(0)
    @Max(MAX_RULE_PERCENT)
    percent?: number | null;

    @IsOptional()
    @IsNumber()
    @Min(0)
    @Max(MAX_RULE_AMOUNT)
    amount?: number | null;

    @IsOptional()
    @IsDateString()
    startDate?: string | null;

    @IsOptional()
    @IsDateString()
    endDate?: string | null;
}
