import { BillingModule } from '../billing/billing.module';
import { Module } from '@nestjs/common';
import { ReturnReportService } from './return-report.service';
import { ReturnReportController } from './return-report.controller';

@Module({
    imports: [BillingModule],
    controllers: [ReturnReportController],
    providers: [ReturnReportService],
    exports: [ReturnReportService]
})
export class ReturnReportModule { }
