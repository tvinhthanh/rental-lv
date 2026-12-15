import { BillingModule } from '../billing/billing.module';
import { Module } from '@nestjs/common';
import { DepositController } from './deposit.controller';
import { DepositService } from './deposit.service';

@Module({
    imports: [BillingModule],
    controllers: [DepositController],
    providers: [DepositService],
    exports: [DepositService]
})
export class DepositModule { }
