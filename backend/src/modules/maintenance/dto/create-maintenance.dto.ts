import { IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString } from 'class-validator';
import { MAINTENANCE_STATUSES } from '../../vehicle/vehicle-status';

export class CreateMaintenanceDto {
    @IsString()
    vehicleId!: string;

    @IsString()
    title!: string;

    @IsOptional()
    @IsString()
    description?: string;

    @IsDateString()
    maintenanceDate!: string;

    @IsOptional()
    @IsInt()
    odometer?: number;

    @IsOptional()
    @IsString()
    performedBy?: string;

    @IsOptional()
    @IsNumber()
    cost?: number;

    @IsOptional()
    @IsIn(MAINTENANCE_STATUSES)
    status?: string;

    @IsOptional()
    @IsDateString()
    nextMaintenanceAt?: string;
}
