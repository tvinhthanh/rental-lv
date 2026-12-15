import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { BillingService } from './billing.service';
import { CreateInvoiceDto } from './dto/create-invoice.dto';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { CreateSurchargeDto } from './dto/create-surcharge.dto';
import { BillingQueryDto } from './dto/billing-query.dto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AccessService, AuthUser } from '@/common/access/access';
import { Authenticated, Staff } from '@/common/access/decorators';

@ApiTags('billing')
@ApiBearerAuth()
@Authenticated()
@Controller('billing')
export class BillingController {
    constructor(private billing: BillingService, private access: AccessService) { }

    //  INVOICE — customers see only their own
    @Get('invoices')
    async findAllInvoices(@Query() query: BillingQueryDto, @CurrentUser() user: AuthUser) {
        const customerId = await this.access.scopeCustomerId(user);
        return this.billing.findAllInvoices(query, customerId);
    }

    @Get('invoices/branch/:branchId')
    @Staff()
    findByBranch(@Param('branchId') branchId: string) {
        return this.billing.findByBranch(branchId);
    }

    @Get('invoices/:id')
    async findInvoice(@Param('id') id: string, @CurrentUser() user: AuthUser) {
        await this.access.assertOwnsInvoice(user, id);
        return this.billing.findInvoice(id);
    }

    @Post('invoices')
    @Staff()
    createInvoice(@Body() dto: CreateInvoiceDto) {
        return this.billing.createInvoice(dto);
    }

    @Post('invoices/:id/deposit')
    @Staff()
    applyDeposit(@Param('id') id: string, @Body() body: { depositApplied: number }) {
        return this.billing.applyDeposit(id, Number(body?.depositApplied));
    }

    //  PAYMENT — recorded by staff (online payments go through payment-gateway)
    @Post('payments')
    @Staff()
    createPayment(@Body() dto: CreatePaymentDto) {
        return this.billing.createPayment(dto);
    }

    @Post('payments/cash')
    @Staff()
    createCashPayment(@Body() dto: CreatePaymentDto) {
        return this.billing.createPayment({ ...dto, method: 'CASH' });
    }

    @Get('payments/:invoiceId')
    async payments(@Param('invoiceId') invoiceId: string, @CurrentUser() user: AuthUser) {
        await this.access.assertOwnsInvoice(user, invoiceId);
        return this.billing.findPayments(invoiceId);
    }

    //  SURCHARGE
    @Get('surcharges')
    @Staff()
    findAllSurcharges(@Query() query: BillingQueryDto) {
        return this.billing.findAllSurcharges(query);
    }

    @Get('surcharges/branch/:branchId')
    @Staff()
    findSurchargesByBranch(@Param('branchId') branchId: string) {
        return this.billing.findSurchargesByBranch(branchId);
    }

    @Post('surcharges')
    @Staff()
    addSurcharge(@Body() dto: CreateSurchargeDto) {
        return this.billing.addSurcharge(dto);
    }

    @Get('surcharges/:invoiceId')
    async surcharges(@Param('invoiceId') invoiceId: string, @CurrentUser() user: AuthUser) {
        await this.access.assertOwnsInvoice(user, invoiceId);
        return this.billing.findSurcharges(invoiceId);
    }
}
