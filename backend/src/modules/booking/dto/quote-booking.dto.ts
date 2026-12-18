import { IsDateString, IsNotEmpty, IsOptional, IsString } from 'class-validator';

/** Price preview for a booking form (POST /bookings/quote). */
export class QuoteBookingDto {
    @IsNotEmpty()
    @IsString()
    vehicleId!: string;

    @IsNotEmpty()
    @IsDateString()
    pickupDate!: string;

    @IsNotEmpty()
    @IsDateString()
    returnDate!: string;

    @IsOptional()
    @IsString()
    promotionId?: string;

    /** Staff only: quote for this customer (their paid-plan discount). Ignored for customers. */
    @IsOptional()
    @IsString()
    customerId?: string;
}
