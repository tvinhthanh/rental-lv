import { IsDateString, IsIn, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, Matches, Max, Min, ValidateIf } from 'class-validator';

export const PROMOTION_STATUSES = ['ACTIVE', 'INACTIVE'] as const;

/** Exactly one of discountPercent / discountAmount (checked in the service). */
export class CreatePromotionDto {
    @IsNotEmpty()
    @IsString()
    @Matches(/^[A-Z0-9]+$/, { message: 'code must be uppercase alphanumeric' })
    code!: string;

    @IsNotEmpty()
    @IsString()
    name!: string;

    @IsOptional()
    @IsString()
    description?: string;

    @ValidateIf(o => o.discountAmount == null)
    @IsNumber()
    @Min(0)
    @Max(100)
    discountPercent?: number;

    @ValidateIf(o => o.discountPercent == null)
    @IsNumber()
    @Min(0)
    discountAmount?: number;

    @IsOptional()
    @IsInt()
    @Min(1)
    usageLimit?: number;

    @IsOptional()
    @IsDateString()
    startDate?: string;

    @IsOptional()
    @IsDateString()
    endDate?: string;

    @IsOptional()
    @IsIn(PROMOTION_STATUSES)
    status?: string;
}
