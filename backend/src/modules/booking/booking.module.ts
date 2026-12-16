import { Module, forwardRef } from '@nestjs/common';
import { BookingService } from './booking.service';
import { BookingController } from './booking.controller';
import { NotificationModule } from '../notification/notification.module';
import { BullModule } from '@nestjs/bull';
import { BookingProcessor, PendingBookingSweeper } from './booking.processor';
import { ContractModule } from '../contact/contract.module';

@Module({
    imports: [
        forwardRef(() => NotificationModule),
        ContractModule,
        BullModule.registerQueue({
            name: 'booking-queue',
        }),
    ],
    controllers: [BookingController],
    providers: [BookingService, BookingProcessor, PendingBookingSweeper],
    exports: [BookingService, BullModule]
})
export class BookingModule { }
