import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import { AdminOnly, Authenticated, Staff } from '@/common/access/decorators';
import { AccessService, AuthUser } from '@/common/access/access';
import { PrismaService } from '@/prisma/prisma.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ContractService } from './contract.service';
import { CreateContractDto } from './dto/create-contract.dto';
import { UpdateContractDto } from './dto/update-contract.dto';
import { SignContractDto } from './dto/sign-contract.dto';
import { ListContractsQuery } from './dto/list-contracts.query';

async function sendPdf(service: ContractService, res: Response, id: string, contractNo: string) {
    const buffer = await service.renderPdf(id);
    res.set({
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="hop-dong-${contractNo}.pdf"`,
        'Cache-Control': 'no-store',
    });
    res.send(buffer);
}

@Controller('contracts')
@Staff()
export class ContractController {
    constructor(
        private service: ContractService,
        private prisma: PrismaService,
        private access: AccessService,
    ) { }

    /** Name printed as the staff member who drew the contract up. */
    private async actorName(user: AuthUser) {
        const u = await this.prisma.user.findUnique({ where: { id: user.id }, select: { name: true, employee: { select: { fullName: true } } } });
        return u?.employee?.fullName || u?.name || user.email;
    }

    @Get()
    @AdminOnly()
    list(@Query() q: ListContractsQuery) {
        return this.service.findAll(q);
    }

    @Get('defaults')
    defaults() {
        return this.service.defaults();
    }

    @Get('branch/:branchId')
    async findByBranch(@Param('branchId') branchId: string, @Query() q: ListContractsQuery, @CurrentUser() user: AuthUser) {
        await this.access.assertStaffBranch(user, branchId);
        return this.service.findByBranch(branchId, q);
    }

    @Get('booking/:bookingId')
    async findByBooking(@Param('bookingId') bookingId: string, @CurrentUser() user: AuthUser) {
        await this.access.assertBookingInStaffBranch(user, bookingId);
        return this.service.findByBooking(bookingId);
    }

    /** The PDF built on the fly from the current data. */
    @Get(':id/pdf')
    async pdf(@Param('id') id: string, @CurrentUser() user: AuthUser, @Res() res: Response) {
        await this.access.assertContractInStaffBranch(user, id);
        const contract = await this.service.findOne(id);
        await sendPdf(this.service, res, id, contract.contractNo);
    }

    @Get(':id')
    async detail(@Param('id') id: string, @CurrentUser() user: AuthUser) {
        await this.access.assertContractInStaffBranch(user, id);
        return this.service.findOne(id);
    }

    @Post()
    async create(@Body() dto: CreateContractDto, @CurrentUser() user: AuthUser) {
        await this.access.assertBookingInStaffBranch(user, dto.bookingId);
        return this.service.create(dto, { id: user.id, name: await this.actorName(user) });
    }

    @Put(':id')
    async update(@Param('id') id: string, @Body() dto: UpdateContractDto, @CurrentUser() user: AuthUser) {
        await this.access.assertContractInStaffBranch(user, id);
        return this.service.update(id, dto, user.id);
    }

    @Patch(':id/sign')
    async sign(@Param('id') id: string, @Body() dto: SignContractDto, @CurrentUser() user: AuthUser) {
        await this.access.assertContractInStaffBranch(user, id);
        return this.service.sign(id, dto, user.id);
    }

    @Patch(':id/status')
    async changeStatus(@Param('id') id: string, @Body() body: { status: string }, @CurrentUser() user: AuthUser) {
        await this.access.assertContractInStaffBranch(user, id);
        return this.service.changeStatus(id, body?.status, user.id);
    }

    /** Rebuild and store the PDF (after a settings change, or when the earlier upload failed). */
    @Post(':id/pdf')
    async regeneratePdf(@Param('id') id: string, @CurrentUser() user: AuthUser) {
        await this.access.assertContractInStaffBranch(user, id);
        await this.service.findOne(id);
        const result = await this.service.refreshPdf(id);
        return { ...result, contract: await this.service.findOne(id) };
    }

    @Post(':id/attachment')
    @UseInterceptors(FileInterceptor('file'))
    async uploadAttachment(@Param('id') id: string, @UploadedFile() file: Express.Multer.File, @CurrentUser() user: AuthUser) {
        await this.access.assertContractInStaffBranch(user, id);
        return this.service.attachFile(id, file, user.id);
    }

    @Delete(':id')
    @AdminOnly()
    delete(@Param('id') id: string, @CurrentUser() user: AuthUser) {
        return this.service.delete(id, user.id);
    }
}

/** Customer side: the contract of one of their own bookings. Separate class so the staff-only guard above does not apply. */
@Controller('contracts/mine')
@Authenticated()
export class MyContractController {
    constructor(
        private service: ContractService,
        private access: AccessService,
    ) { }

    @Get('booking/:bookingId')
    async summary(@Param('bookingId') bookingId: string, @CurrentUser() user: AuthUser) {
        await this.access.assertOwnsBooking(user, bookingId);
        const c = await this.service.findByBooking(bookingId);
        if (!c) return null;
        // Signatures and internal notes stay with staff.
        return { id: c.id, contractNo: c.contractNo, status: c.status, signedAt: c.signedAt, startDate: c.startDate, endDate: c.endDate, totalAmount: c.totalAmount, depositAmount: c.depositAmount };
    }

    @Get('booking/:bookingId/pdf')
    async pdf(@Param('bookingId') bookingId: string, @CurrentUser() user: AuthUser, @Res() res: Response) {
        await this.access.assertOwnsBooking(user, bookingId);
        const c = await this.service.findByBooking(bookingId);
        if (!c) {
            res.status(404).json({ statusCode: 404, message: 'Đơn đặt xe chưa có hợp đồng' });
            return;
        }
        await sendPdf(this.service, res, c.id, c.contractNo);
    }
}
