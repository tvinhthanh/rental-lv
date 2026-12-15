import { Module, forwardRef } from '@nestjs/common';
import { BookingService } from './booking.service';
import { BookingController } from './booking.controller';
import { NotificationModule } from '../notification/notification.module';
import { BullModule } from '@nestjs/bull';
import { BookingProcessor } from './booking.processor';

@Module({
    imports: [
        forwardRef(() => NotificationModule),
        BullModule.registerQueue({
            name: 'booking-queue',
        }),
    ],
    controllers: [BookingController],
    providers: [BookingService, BookingProcessor],
    exports: [BookingService, BullModule]
})
export class BookingModule { }
