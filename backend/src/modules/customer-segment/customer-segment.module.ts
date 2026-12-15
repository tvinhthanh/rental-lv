import { Module } from '@nestjs/common';
import { CustomerSegmentController } from './customer-segment.controller';
import { CustomerSegmentService } from './customer-segment.service';

@Module({
    controllers: [CustomerSegmentController],
    providers: [CustomerSegmentService],
    exports: [CustomerSegmentService]
})
export class CustomerSegmentModule { }

