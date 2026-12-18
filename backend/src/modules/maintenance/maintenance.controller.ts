import { Staff } from '@/common/access/decorators';
import { AccessService, AuthUser } from '@/common/access/access';
import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { MaintenanceService } from './maintenance.service';
import { CreateMaintenanceDto } from './dto/create-maintenance.dto';
import { UpdateMaintenanceDto } from './dto/update-maintenance.dto';
import { MaintenanceQueryDto } from './dto/maintenance-query.dto';

/** Employees see and change maintenance only for vehicles of their branch; admins for all. */
@Staff()
@Controller('maintenance')
export class MaintenanceController {
    constructor(private service: MaintenanceService, private access: AccessService) { }

    @Get()
    async list(@Query() query: MaintenanceQueryDto, @CurrentUser() user: AuthUser) {
        query.branchId = await this.access.scopeStaffBranchId(user, query.branchId);
        return this.service.findAll(query);
    }

    @Get(':id')
    async detail(@Param('id') id: string, @CurrentUser() user: AuthUser) {
        await this.access.assertMaintenanceInStaffBranch(user, id);
        return this.service.findOne(id);
    }

    @Post()
    async create(@Body() dto: CreateMaintenanceDto, @CurrentUser() user: AuthUser) {
        await this.access.assertVehicleInStaffBranch(user, dto.vehicleId);
        return this.service.create(dto, user.id);
    }

    @Put(':id')
    async update(@Param('id') id: string, @Body() dto: UpdateMaintenanceDto, @CurrentUser() user: AuthUser) {
        await this.access.assertMaintenanceInStaffBranch(user, id);
        return this.service.update(id, dto, user.id);
    }

    @Delete(':id')
    async delete(@Param('id') id: string, @CurrentUser() user: AuthUser) {
        await this.access.assertMaintenanceInStaffBranch(user, id);
        return this.service.delete(id, user.id);
    }

    @Get('branch/:branchId')
    async getByBranch(@Param('branchId') branchId: string, @CurrentUser() user: AuthUser) {
        await this.access.assertStaffBranch(user, branchId);
        return this.service.findByBranch(branchId);
    }

    @Patch(':id/complete')
    async complete(@Param('id') id: string, @CurrentUser() user: AuthUser) {
        await this.access.assertMaintenanceInStaffBranch(user, id);
        return this.service.completeMaintenance(id, user.id);
    }
}
