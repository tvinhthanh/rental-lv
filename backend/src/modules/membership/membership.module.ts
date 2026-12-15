import { Module } from '@nestjs/common';
import { PaymentGatewayModule } from '../payment-gateway/payment-gateway.module';
import { MembershipController } from './membership.controller';
import { MembershipService } from './membership.service';

@Module({
    imports: [PaymentGatewayModule],
    controllers: [MembershipController],
    providers: [MembershipService],
    exports: [MembershipService],
})
export class MembershipModule { }
