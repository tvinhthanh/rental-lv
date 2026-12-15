import { Module } from '@nestjs/common';
import { VehicleBrandController } from './vehicle-brand.controller';
import { VehicleBrandService } from './vehicle-brand.service';

@Module({
    controllers: [VehicleBrandController],
    providers: [VehicleBrandService],
})
export class VehicleBrandModule { }
