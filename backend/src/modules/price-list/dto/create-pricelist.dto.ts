import { MaxLength, IsBoolean, IsNotEmpty, IsNumber, IsOptional, IsPositive, IsString, Max, Min } from 'class-validator';

/** Upper bound for any rate (VND), against typos with extra zeros. */
export const MAX_RATE = 1_000_000_000;

/** Rates: dailyRate > 0; hourly/weekend/holiday ≥ 0 or omitted (then the daily rate applies). */
export class CreatePriceListDto {
    @IsNotEmpty()
    @IsString()
    name!: string;

    @IsOptional()
    @IsString()
    description?: string;

    /** Car photo for the home page card (upload URL or a vehicle photo) */
    @IsOptional()
    @IsString()
    @MaxLength(1000)
    imageUrl?: string;

    @IsOptional()
    @IsString()
    currency?: string; // default VND

    @IsNotEmpty()
    @IsNumber()
    @IsPositive()
    @Max(MAX_RATE)
    dailyRate!: number;

    @IsOptional()
    @IsNumber()
    @Min(0)
    @Max(MAX_RATE)
    hourlyRate?: number;

    @IsOptional()
    @IsNumber()
    @Min(0)
    @Max(MAX_RATE)
    weekendRate?: number;

    @IsOptional()
    @IsNumber()
    @Min(0)
    @Max(MAX_RATE)
    holidayRate?: number;

    @IsOptional()
    @IsBoolean()
    isActive?: boolean;
}
