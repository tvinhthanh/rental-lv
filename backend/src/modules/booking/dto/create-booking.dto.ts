import { IsDateString, IsNotEmpty, IsOptional, IsString, IsNumber, Min } from 'class-validator';

export class CreateBookingDto {
    /** Required for staff; customers always book for themselves (set by the controller). */
    @IsOptional()
    @IsString()
    customerId?: string;

    @IsNotEmpty()
    @IsString()
    vehicleId!: string;

    /**
     * Pickup branch. Must be the vehicle's branch; taken from the vehicle when omitted (empty).
     * Defaults to '' rather than undefined so the controller's staff-branch check keeps a string
     * (it refuses an employee who sends none).
     */
    @IsOptional()
    @IsString()
    branchId: string = '';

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
