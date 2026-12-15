import { IsArray, IsInt, IsNumber, IsOptional, IsString, Min } from 'class-validator';

export class CreateReturnReportDto {
    @IsString()
    bookingId!: string;

    @IsOptional()
    @IsInt()
    @Min(0)
    odoEnd?: number;

    @IsOptional()
    @IsInt()
    @Min(0)
    fuelLevelEnd?: number;

    @IsOptional()
    @IsString()
    damageNote?: string;

    @IsOptional()
    @IsNumber()
    @Min(0)
    extraCharge?: number;

    @IsOptional()
    @IsString()
    condition?: string;

    @IsOptional()
    @IsString()
    checklist?: string;

    @IsOptional()
    @IsString()
    returnBranchId?: string;

    @IsOptional()
    @IsString()
    note?: string;

    @IsOptional()
    @IsArray()
    photoUrls?: string[];

    // Surcharge helpers
    @IsOptional()
    @IsNumber()
    @Min(0)
    fuelSurchargeAmount?: number;

    @IsOptional()
    @IsNumber()
    @Min(0)
    overKmSurchargeAmount?: number;

    @IsOptional()
    @IsNumber()
    @Min(0)
    damageSurchargeAmount?: number;

    @IsOptional()
    @IsNumber()
    @Min(0)
    fuelPricePerPercent?: number;

    @IsOptional()
    @IsNumber()
    @Min(0)
    overKmPricePerKm?: number;

    @IsOptional()
    @IsNumber()
    @Min(0)
    allowedKm?: number;

    @IsOptional()
    @IsNumber()
    @Min(0)
    damageCharge?: number;
}
