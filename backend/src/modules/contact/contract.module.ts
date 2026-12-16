import { Module } from '@nestjs/common';
import { ContractService } from './contract.service';
import { ContractController, MyContractController } from './contract.controller';
import { CloudinaryModule } from '@/cloudinary/cloudinary.module';
import { CloudinaryService } from '@/cloudinary/cloudinary.service';

@Module({
    imports: [CloudinaryModule],
    controllers: [MyContractController, ContractController],
    providers: [ContractService, CloudinaryService],
    exports: [ContractService]
})
export class ContractModule { }
