import { Body, Controller, Delete, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { EmployeeService } from './employee.service';
import { EmployeeQueryDto } from './dto/employee-query.dto';
import { CreateEmployeeDto } from './dto/create-employee.dto';
import { UpdateEmployeeDto } from './dto/update-employee.dto';
import { PrismaService } from '@/prisma/prisma.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AccessService, AuthUser } from '@/common/access/access';
import { AdminOnly, Staff } from '@/common/access/decorators';

@Controller('employees')
@UseGuards(JwtAuthGuard)
export class EmployeeController {
    constructor(private service: EmployeeService, private access: AccessService) { }

    @Get()
    @Staff()
    list(@Query() query: EmployeeQueryDto) {
        return this.service.findAll(query);
    }

    @Get(':id')
    @Staff()
    detail(@Param('id') id: string) {
        return this.service.findOne(id);
    }

    @Post()
    @AdminOnly()
    create(@Body() dto: CreateEmployeeDto) {
        return this.service.create(dto);
    }

    @Put(':id')
    @AdminOnly()
    update(@Param('id') id: string, @Body() dto: UpdateEmployeeDto) {
        return this.service.update(id, dto);
    }

    @Delete(':id')
    @AdminOnly()
    delete(@Param('id') id: string) {
        return this.service.delete(id);
    }

    @Get('user/:id')
    getByUserId(@Param('id') id: string, @CurrentUser() user: AuthUser) {
        this.access.assertSelfOrStaff(user, id);
        return this.service.getByUserId(id);
    }

}
