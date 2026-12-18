import { Staff } from '@/common/access/decorators';
import { AccessService, AuthUser } from '@/common/access/access';
import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { VehicleDocumentService } from './vehicle-document.service';
import { VehicleDocumentQueryDto } from './dto/vehicle-document-query.dto';
import { CreateVehicleDocumentDto } from './dto/create-vehicle-document.dto';
import { UpdateVehicleDocumentDto } from './dto/update-vehicle-document.dto';

/**
 * Staff only, scoped like maintenance: an employee sees and changes documents of their branch's
 * vehicles only (documents decide whether a car is shown to customers). Customers see a trimmed
 * view (type and validity) embedded in the public vehicle detail.
 */
@Staff()
@Controller('vehicle-documents')
export class VehicleDocumentController {
    constructor(private service: VehicleDocumentService, private access: AccessService) { }

    @Get()
    async list(@Query() query: VehicleDocumentQueryDto, @CurrentUser() user: AuthUser) {
        const branchId = await this.access.staffBranchId(user);
        return this.service.findAll(query, branchId ?? undefined);
    }

    @Get(':id')
    async detail(@Param('id') id: string, @CurrentUser() user: AuthUser) {
        const doc = await this.service.findOne(id);
        await this.access.assertVehicleInStaffBranch(user, doc.vehicleId);
        return doc;
    }

    @Post()
    async create(@Body() dto: CreateVehicleDocumentDto, @CurrentUser() user: AuthUser) {
        await this.access.assertVehicleInStaffBranch(user, dto.vehicleId);
        return this.service.create(dto, user.id);
    }

    @Put(':id')
    async update(@Param('id') id: string, @Body() dto: UpdateVehicleDocumentDto, @CurrentUser() user: AuthUser) {
        const doc = await this.service.findOne(id);
        await this.access.assertVehicleInStaffBranch(user, doc.vehicleId);
        return this.service.update(id, dto, user.id);
    }

    @Delete(':id')
    async delete(@Param('id') id: string, @CurrentUser() user: AuthUser) {
        const doc = await this.service.findOne(id);
        await this.access.assertVehicleInStaffBranch(user, doc.vehicleId);
        return this.service.delete(id, user.id);
    }
}
