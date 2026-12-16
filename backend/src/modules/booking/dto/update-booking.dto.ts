import { IsDateString, IsOptional, IsString, IsNumber, Min } from 'class-validator';

export class UpdateBookingDto {
    /** Pickup branch. Must be the vehicle's branch; follows the vehicle when omitted. */
    @IsOptional()
    @IsString()
    branchId?: string;

    @IsOptional()
    @IsString()
    returnBranchId?: string;

    @IsOptional()
    @IsString()
    vehicleId?: string;

    @IsOptional()
    @IsDateString()
    pickupDate?: string;

    @IsOptional()
    @IsDateString()
    returnDate?: string;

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

    @IsOptional()
    @IsString()
    cancelReason?: string;

    @IsOptional()
    @IsString()
    status?: string;
}
