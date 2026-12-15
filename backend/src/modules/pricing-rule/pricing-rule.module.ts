import { Module } from '@nestjs/common';
import { PricingRuleController } from './pricing-rule.controller';
import { PricingRuleService } from './pricing-rule.service';

@Module({
    controllers: [PricingRuleController],
    providers: [PricingRuleService],
    exports: [PricingRuleService]
})
export class PricingRuleModule { }

