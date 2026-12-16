import { IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';

/** A DRAFT contract: what the booking does not own. Dates and amount follow the booking. */
export class UpdateContractDto {
    @IsOptional()
    @IsNumber()
    @Min(0)
    depositAmount?: number;

    @IsOptional()
    @IsString()
    @MaxLength(20000)
    terms?: string;

    @IsOptional()
    @IsString()
    @MaxLength(2000)
    notes?: string;
}
