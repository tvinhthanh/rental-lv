import { Module } from '@nestjs/common';
import { LoyaltyProgramController } from './loyalty-program.controller';
import { LoyaltyProgramService } from './loyalty-program.service';

@Module({
    controllers: [LoyaltyProgramController],
    providers: [LoyaltyProgramService],
    exports: [LoyaltyProgramService]
})
export class LoyaltyProgramModule { }

