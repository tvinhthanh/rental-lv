import { IsIn } from 'class-validator';
import { MANUAL_VEHICLE_STATUSES } from '../vehicle-status';

/** RENTED and MAINTENANCE are derived (handover / maintenance tickets) and cannot be set by hand. */
export class UpdateVehicleStatusDto {
    @IsIn(MANUAL_VEHICLE_STATUSES, { message: `status must be one of: ${MANUAL_VEHICLE_STATUSES.join(', ')}` })
    status!: string;
}
