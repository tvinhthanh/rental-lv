import { Staff } from '@/common/access/decorators';
import { AccessService, AuthUser } from '@/common/access/access';
import { Body, Controller, Delete, ForbiddenException, Get, Param, Post, Put, Query } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { DepositDetailService } from './deposit-detail.service';
import { DepositDetailQueryDto } from './dto/deposit-detail-query.dto';
import { CreateDepositDetailDto } from './dto/create-deposit-detail.dto';
import { UpdateDepositDetailDto } from './dto/update-deposit-detail.dto';

@Staff()
@Controller('deposit-details')
export class DepositDetailController {
    constructor(private service: DepositDetailService, private access: AccessService) { }

    /** Employees must name a deposit of their branch; only admins can list across deposits. */
    @Get()
    async list(@Query() query: DepositDetailQueryDto, @CurrentUser() user: AuthUser) {
        if (await this.access.staffBranchId(user)) {
            if (!query.depositId) throw new ForbiddenException('Nhân viên cần chọn một khoản cọc (depositId) của chi nhánh mình');
            await this.access.assertDepositInStaffBranch(user, query.depositId);
        }
        return this.service.findAll(query);
    }

    @Get(':id')
    async detail(@Param('id') id: string, @CurrentUser() user: AuthUser) {
        await this.access.assertDepositDetailInStaffBranch(user, id);
        return this.service.findOne(id);
    }

    @Post()
    async create(@Body() dto: CreateDepositDetailDto, @CurrentUser() user: AuthUser) {
        await this.access.assertDepositInStaffBranch(user, dto.depositId);
        return this.service.create(dto, user.id);
    }

    @Put(':id')
    async update(@Param('id') id: string, @Body() dto: UpdateDepositDetailDto, @CurrentUser() user: AuthUser) {
        await this.access.assertDepositDetailInStaffBranch(user, id);
        return this.service.update(id, dto, user.id);
    }

    @Delete(':id')
    async delete(@Param('id') id: string, @CurrentUser() user: AuthUser) {
        await this.access.assertDepositDetailInStaffBranch(user, id);
        return this.service.delete(id, user.id);
    }
}
