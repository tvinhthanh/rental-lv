import { Module } from '@nestjs/common';
import { VehicleService } from './vehicle.service';
import { VehicleController } from './vehicle.controller';
import { VehicleViewCounterService } from './vehicle-view-counter.service';
import { VehicleBrandService } from '../brand/vehicle-brand.service';
import { NotificationModule } from '../notification/notification.module';

@Module({
    imports: [NotificationModule],
    controllers: [VehicleController],
    providers: [VehicleService, VehicleViewCounterService, VehicleBrandService],
    exports: [VehicleService]
})
export class VehicleModule { }
