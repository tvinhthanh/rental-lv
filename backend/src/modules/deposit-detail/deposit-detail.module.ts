import { Module } from '@nestjs/common';
import { DepositDetailController } from './deposit-detail.controller';
import { DepositDetailService } from './deposit-detail.service';

@Module({
    controllers: [DepositDetailController],
    providers: [DepositDetailService],
    exports: [DepositDetailService]
})
export class DepositDetailModule { }

