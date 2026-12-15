import { IsDateString, IsNotEmpty, IsOptional, IsString, IsNumber, Min } from 'class-validator';

export class CreateBookingDto {
    /** Required for staff; customers always book for themselves (set by the controller). */
    @IsOptional()
    @IsString()
    customerId?: string;

    @IsNotEmpty()
    @IsString()
    vehicleId!: string;

    @IsNotEmpty()
    @IsString()
    branchId!: string;

    @IsOptional()
    @IsString()
    returnBranchId?: string;

    @IsNotEmpty()
    @IsDateString()
    pickupDate!: string;

    @IsNotEmpty()
    @IsDateString()
    returnDate!: string;

    @IsOptional()
    @IsNumber()
    @Min(0)
    discountAmount?: number;

    @IsOptional()
    @IsString()
    promotionId?: string;

    @IsOptional()
    @IsString()
    note?: string;
}
