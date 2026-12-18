import { IsIn, IsInt, IsMongoId, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { LOYALTY_TYPES } from '../loyalty-types';

export class CreateLoyaltyTransactionDto {
    @IsNotEmpty()
    @IsMongoId()
    customerId!: string;

    @IsOptional()
    @IsMongoId()
    programId?: string;

    /** Required for earn and redeem. */
    @IsOptional()
    @IsMongoId()
    bookingId?: string;

    @IsIn(LOYALTY_TYPES)
    type!: string;

    /** redeem: points to spend (> 0); adjust: signed correction; earn: ignored (computed from the program). */
    @IsOptional()
    @IsInt()
    points?: number;

    /** Reason, required. */
    @IsNotEmpty()
    @IsString()
    @MaxLength(500)
    note!: string;
}
