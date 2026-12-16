import { Module, forwardRef } from '@nestjs/common';
import { NotificationModule } from '../notification/notification.module';
import { LeadController } from './lead.controller';
import { LeadService } from './lead.service';

@Module({
    imports: [forwardRef(() => NotificationModule)],
    controllers: [LeadController],
    providers: [LeadService],
})
export class LeadModule { }
