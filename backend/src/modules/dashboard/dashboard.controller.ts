import { Controller, Get } from '@nestjs/common';
import { AdminOnly } from '@/common/access/decorators';
import { DashboardService } from './dashboard.service';

@Controller('dashboard')
export class DashboardController {
    constructor(private service: DashboardService) { }

    /** Admin dashboard figures, computed server-side and cached for 60 s. */
    @Get('stats')
    @AdminOnly()
    stats() {
        return this.service.stats();
    }
}
