import { IsNumber, IsOptional, IsPositive, IsString } from 'class-validator';

export class CreateDepositDto {
    @IsString()
    bookingId!: string;

    /** Ignored: taken from the booking. */

    @IsOptional()

    @IsString()
    customerId?: string;

    @IsNumber()

    @IsPositive()
    totalAmount!: number;

    @IsOptional()
    @IsString()
    status?: string;

    @IsOptional()
    @IsString()
    paymentMethod?: string;

    @IsOptional()
    @IsString()
    notes?: string;
}
