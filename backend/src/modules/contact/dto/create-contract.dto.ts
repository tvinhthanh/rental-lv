import { IsMongoId, IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';

/**
 * Dates and amount are not taken from the request: the contract copies them from the booking,
 * so the two can never disagree.
 */
export class CreateContractDto {
    @IsMongoId()
    bookingId!: string;

    /** Defaults to the configured share of the total (30%), rounded to 1,000 đ. */
    @IsOptional()
    @IsNumber()
    @Min(0)
    depositAmount?: number;

    /** Articles from 4 on. Defaults to the terms configured in settings. */
    @IsOptional()
    @IsString()
    @MaxLength(20000)
    terms?: string;

    @IsOptional()
    @IsString()
    @MaxLength(2000)
    notes?: string;
}
