import { IsInt, IsNotEmpty, IsOptional, IsString, Max, Min, IsArray } from 'class-validator';

export class CreateReviewDto {
    /** Required: the COMPLETED booking being reviewed. */
    @IsNotEmpty()
    @IsString()
    bookingId!: string;

    /** Ignored: taken from the booking. Kept optional for older clients. */
    @IsOptional()
    @IsString()
    customerId?: string;

    /** Ignored: taken from the booking. */
    @IsOptional()
    @IsString()
    vehicleId?: string;

    @IsNotEmpty()
    @IsInt()
    @Min(1)
    @Max(5)
    rating!: number;

    @IsOptional()
    @IsString()
    comment?: string;

    @IsOptional()
    @IsArray()
    @IsString({ each: true })
    photos?: string[];
}

