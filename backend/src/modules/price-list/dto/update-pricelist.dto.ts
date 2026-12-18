import { MaxLength, IsBoolean, IsNumber, IsOptional, IsPositive, IsString, Max, Min } from 'class-validator';
import { MAX_RATE } from './create-pricelist.dto';

export class UpdatePriceListDto {
    @IsOptional()
    @IsString()
    name?: string;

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
    currency?: string;

    @IsOptional()
    @IsNumber()
    @IsPositive()
    @Max(MAX_RATE)
    dailyRate?: number;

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
