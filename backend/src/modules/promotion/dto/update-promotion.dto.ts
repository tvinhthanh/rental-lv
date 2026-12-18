import { Transform } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, Matches, Max, Min } from 'class-validator';
import { PROMOTION_STATUSES } from './create-promotion.dto';

/** '' from a cleared form field means "remove" like null. */
const emptyToNull = ({ value }: { value: unknown }) => (value === '' ? null : value);

/**
 * `null` (or '') clears startDate, endDate, usageLimit, and the discount type not in use.
 * Sending only one discount type switches to it (the other is cleared).
 */
export class UpdatePromotionDto {
    @IsOptional()
    @IsString()
    @Matches(/^[A-Z0-9]+$/, { message: 'code must be uppercase alphanumeric' })
    code?: string;

    @IsOptional()
    @IsString()
    name?: string;

    @IsOptional()
    @IsString()
    description?: string;

    @IsOptional()
    @Transform(emptyToNull)
    @IsNumber()
    @Min(0)
    @Max(100)
    discountPercent?: number | null;

    @IsOptional()
    @Transform(emptyToNull)
    @IsNumber()
    @Min(0)
    discountAmount?: number | null;

    @IsOptional()
    @Transform(emptyToNull)
    @IsInt()
    @Min(1)
    usageLimit?: number | null;

    @IsOptional()
    @Transform(emptyToNull)
    @IsDateString()
    startDate?: string | null;

    @IsOptional()
    @Transform(emptyToNull)
    @IsDateString()
    endDate?: string | null;

    @IsOptional()
    @IsIn(PROMOTION_STATUSES)
    status?: string;
}
