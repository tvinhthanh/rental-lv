import { IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString } from 'class-validator';
import { MAINTENANCE_STATUSES } from '../../vehicle/vehicle-status';

export class UpdateMaintenanceDto {
    @IsOptional()
    @IsString()
    title?: string;

    @IsOptional()
    @IsString()
    description?: string;

    @IsOptional()
    @IsDateString()
    maintenanceDate?: string;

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
