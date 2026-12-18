import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ContractService } from '../contact/contract.service';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateInvoiceDto } from './dto/create-invoice.dto';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { CreateSurchargeDto } from './dto/create-surcharge.dto';
import { BillingQueryDto } from './dto/billing-query.dto';
import { randomUUID } from 'crypto';
import { LoyaltyTransactionService } from '../loyalty-transaction/loyalty-transaction.service';

type Tx = Prisma.TransactionClient;

/** VND has no minor unit; keep every stored amount a whole number. */
const money = (n: number) => Math.round(n);

/** Surcharge types created automatically from a return report (replaced when the report is re-submitted). */
export const RETURN_SURCHARGE_TYPES = ['FUEL_SHORTAGE', 'OVER_MILEAGE', 'DAMAGE', 'OTHER'];

const BOOKING_SUMMARY = { include: { customer: true, vehicle: { include: { category: true, branch: true } }, branch: true } };

/**
 * Invoice maths (single source of truth):
 *   taxable    = subtotal − discountTotal + surchargeTotal
 *   vatAmount  = taxable × vatPercent / 100
 *   totalAmount = taxable + vatAmount − depositApplied        (what is still to be paid by payments)
 *   status     = PAID if successful payments ≥ totalAmount, PARTIAL if some paid, else UNPAID
 */
@Injectable()
export class BillingService {
  constructor(private prisma: PrismaService) { }

  // ===== QUERIES =====
  async findAllInvoices(query: BillingQueryDto = {}, customerId?: string) {
    const page = Number(query.page) || 1;
    const limit = Math.min(Number(query.limit) || 20, 1000);

    const where: Prisma.InvoiceWhereInput = {};
    if (customerId) where.customerId = customerId;
    if (query.branchId) where.booking = { branchId: query.branchId };
    if (query.status) where.status = query.status;
    if (query.search) {
      where.OR = [
        { invoiceNo: { contains: query.search, mode: 'insensitive' } },
        { booking: { bookingCode: { contains: query.search, mode: 'insensitive' } } },
        { customer: { fullName: { contains: query.search, mode: 'insensitive' } } },
      ];
    }

    const [items, total] = await this.prisma.$transaction([
      this.prisma.invoice.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        include: { booking: { include: { customer: true, vehicle: true, branch: true } }, customer: true, payments: true, surcharges: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.invoice.count({ where }),
    ]);
    return { items, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findByBranch(branchId: string) {
    const items = await this.prisma.invoice.findMany({
      where: { booking: { branchId } },
      include: { booking: BOOKING_SUMMARY, customer: true, payments: true, surcharges: true },
      orderBy: { createdAt: 'desc' },
    });
    return { items, total: items.length };
  }

  async findInvoice(id: string) {
    const data = await this.prisma.invoice.findUnique({ where: { id } });
    if (!data) throw new NotFoundException('Invoice not found');
    return data;
  }

  findPayments(invoiceId: string) {
    return this.prisma.payment.findMany({ where: { invoiceId }, orderBy: { paidAt: 'desc' } });
  }

  findSurcharges(invoiceId: string) {
    return this.prisma.surcharge.findMany({ where: { invoiceId } });
  }

  async findAllSurcharges(query: BillingQueryDto = {}) {
    const page = Number(query.page) || 1;
    const limit = Math.min(Number(query.limit) || 20, 1000);

    const where: Prisma.SurchargeWhereInput = {};
    if (query.branchId) where.invoice = { booking: { branchId: query.branchId } };
    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { description: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await this.prisma.$transaction([
      this.prisma.surcharge.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        include: { invoice: { include: { booking: BOOKING_SUMMARY, customer: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.surcharge.count({ where }),
    ]);
    return { items, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  findSurchargesByBranch(branchId: string) {
    return this.prisma.surcharge.findMany({
      where: { invoice: { booking: { branchId } } },
      include: { invoice: { include: { booking: BOOKING_SUMMARY, customer: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  // ===== INVOICE =====

  /**
   * Amounts come from the booking, not the client: subtotal = booking.baseAmount,
   * discount = booking.discountAmount. Staff may add an extra discount and a VAT rate.
   */
  async createInvoice(dto: CreateInvoiceDto) {
    return this.prisma.$transaction(async (tx) => {
      const invoice = await this.createInvoiceForBooking(tx, dto.bookingId, {
        extraDiscount: dto.discountTotal ?? 0,
        vatPercent: dto.vatPercent ?? 0,
      });
      if (dto.depositApplied) await this.applyDepositTx(tx, invoice.id, dto.depositApplied);
      return this.recalcInvoiceTotals(invoice.id, tx);
    });
  }

  /** Creates the invoice for a booking (one per booking). Used by billing and by the return report. */
  async createInvoiceForBooking(tx: Tx, bookingId: string, opts: { extraDiscount?: number; vatPercent?: number } = {}) {
    const booking = await tx.booking.findUnique({ where: { id: bookingId }, include: { invoice: true } });
    if (!booking) throw new NotFoundException('Booking not found');
    if (booking.invoice) throw new BadRequestException('Invoice already exists for this booking');
    if (booking.status === 'CANCELLED') throw new BadRequestException('Cannot invoice a cancelled booking');

    const subtotal = money(booking.baseAmount);
    const discountTotal = Math.min(money(booking.discountAmount + (opts.extraDiscount ?? 0)), subtotal);
    return tx.invoice.create({
      data: {
        invoiceNo: 'INV-' + randomUUID().slice(0, 8).toUpperCase(),
        bookingId,
        customerId: booking.customerId,
        subtotal,
        discountTotal,
        vatPercent: opts.vatPercent ?? 0,
        totalAmount: subtotal - discountTotal,
        status: 'UNPAID',
      },
    });
  }

  // ===== PAYMENT =====

  /** Records a payment (staff). Rejects non-positive amounts, overpayment and paying a closed invoice. */
  async createPayment(dto: CreatePaymentDto) {
    const payment = await this.prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.findUnique({ where: { id: dto.invoiceId } });
      if (!invoice) throw new NotFoundException('Invoice not found');
      if (invoice.status === 'PAID' || invoice.status === 'CANCELLED') {
        throw new BadRequestException(`Invoice is ${invoice.status}`);
      }
      const outstanding = invoice.totalAmount - (await this.paidAmount(tx, invoice.id));
      if (dto.amount > outstanding) {
        throw new BadRequestException(`Amount exceeds outstanding balance (${outstanding})`);
      }

      const created = await tx.payment.create({
        data: {
          invoiceId: dto.invoiceId,
          method: dto.method,
          amount: money(dto.amount),
          referenceNo: dto.referenceNo || (dto.method === 'CASH' ? `CASH-${Date.now()}` : undefined),
          note: dto.note || (dto.method === 'CASH' ? 'Thanh toán tiền mặt' : undefined),
          status: 'SUCCESS',
          paidAt: new Date(),
        },
      });
      await this.recalcInvoiceTotals(dto.invoiceId, tx);
      return created;
    });
    return { message: 'Payment recorded successfully', payment };
  }

  /** Sum of successful payments for an invoice. */
  async paidAmount(tx: Tx | PrismaService, invoiceId: string) {
    const agg = await tx.payment.aggregate({ where: { invoiceId, status: 'SUCCESS' }, _sum: { amount: true } });
    return agg._sum.amount ?? 0;
  }

  // ===== DEPOSIT =====

  /** Sets how much of the booking's deposit is applied to the invoice (absolute value). */
  async applyDeposit(invoiceId: string, depositApplied: number) {
    if (!Number.isFinite(depositApplied) || depositApplied < 0) throw new BadRequestException('depositApplied must be ≥ 0');
    await this.prisma.$transaction(async (tx) => {
      await this.applyDepositTx(tx, invoiceId, depositApplied);
      await this.recalcInvoiceTotals(invoiceId, tx);
    });
    return { message: 'Deposit applied' };
  }

  /**
   * Moves money between the deposit and the invoice so both stay consistent:
   * deposit.usedAmount grows by exactly what the invoice deducts, so the same money
   * can no longer be refunded as well. Capped by the deposit balance and the amount due.
   */
  async applyDepositTx(tx: Tx, invoiceId: string, target: number) {
    const invoice = await tx.invoice.findUnique({ where: { id: invoiceId } });
    if (!invoice) throw new NotFoundException('Invoice not found');
    const deposit = await tx.deposit.findUnique({ where: { bookingId: invoice.bookingId } });
    if (!deposit) throw new BadRequestException('Booking has no deposit');

    const surchargeTotal = await this.surchargeTotal(tx, invoiceId);
    const taxable = invoice.subtotal - invoice.discountTotal + surchargeTotal;
    const due = taxable + money((taxable * invoice.vatPercent) / 100);
    target = money(Math.min(target, Math.max(due, 0)));

    const delta = target - invoice.depositApplied;
    if (delta === 0) return;
    const available = deposit.totalAmount - deposit.usedAmount - deposit.refundedAmount;
    if (delta > available) throw new BadRequestException(`Deposit balance is only ${available}`);

    // Optimistic check: fails if the deposit changed since we read it (concurrent refund/apply).
    const { count } = await tx.deposit.updateMany({
      where: { id: deposit.id, usedAmount: deposit.usedAmount, refundedAmount: deposit.refundedAmount },
      data: { usedAmount: deposit.usedAmount + delta },
    });
    if (count !== 1) throw new BadRequestException('Deposit was modified concurrently, please retry');

    await tx.depositDetail.create({
      data: {
        depositId: deposit.id,
        itemType: 'INVOICE',
        identifier: invoice.invoiceNo,
        amount: -delta,
        notes: delta > 0 ? `Applied to invoice ${invoice.invoiceNo}` : `Released from invoice ${invoice.invoiceNo}`,
      },
    });
    await tx.invoice.update({ where: { id: invoiceId }, data: { depositApplied: target } });
  }

  // ===== SURCHARGE =====
  async addSurcharge(dto: CreateSurchargeDto) {
    return this.prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.findUnique({ where: { id: dto.invoiceId } });
      if (!invoice) throw new NotFoundException('Invoice not found');
      if (invoice.status === 'CANCELLED') throw new BadRequestException('Invoice is cancelled');

      const surcharge = await tx.surcharge.create({
        data: { invoiceId: dto.invoiceId, name: dto.name, description: dto.reason, amount: money(dto.amount) },
      });
      await this.recalcInvoiceTotals(dto.invoiceId, tx);
      return surcharge;
    });
  }

  private async surchargeTotal(tx: Tx | PrismaService, invoiceId: string) {
    const agg = await tx.surcharge.aggregate({ where: { invoiceId, status: 'ACTIVE' }, _sum: { amount: true } });
    return agg._sum.amount ?? 0;
  }

  // ===== TOTALS =====

  /** Recomputes surcharge/VAT/total/status from the stored rows. Call after any change that affects money. */
  async recalcInvoiceTotals(invoiceId: string, tx: Tx | PrismaService = this.prisma) {
    const invoice = await tx.invoice.findUnique({ where: { id: invoiceId } });
    if (!invoice) throw new NotFoundException('Invoice not found');

    const surchargeTotal = await this.surchargeTotal(tx, invoiceId);
    const paid = await this.paidAmount(tx, invoiceId);
    const taxable = invoice.subtotal - invoice.discountTotal + surchargeTotal;
    const vatAmount = money((taxable * invoice.vatPercent) / 100);
    const totalAmount = money(taxable + vatAmount - invoice.depositApplied);

    let status = invoice.status;
    if (status !== 'CANCELLED') status = paid >= totalAmount ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID';

    const updated = await tx.invoice.update({
      where: { id: invoiceId },
      data: { surchargeTotal, vatAmount, totalAmount, status },
    });
    // Loyalty points and totalSpent follow the invoice (earn when PAID, take back on refund/cancel).
    await LoyaltyTransactionService.syncInvoicePointsTx(tx as Tx, updated, paid);

    // A fully paid invoice closes the booking — but only once the car is back.
    // Completing earlier would make the car look free while it is still rented out.
    if (status === 'PAID') {
      const returned = await tx.returnReport.findUnique({ where: { bookingId: updated.bookingId }, select: { id: true } });
      if (returned) {
        await tx.booking.updateMany({
          where: { id: updated.bookingId, status: { notIn: ['COMPLETED', 'CANCELLED'] } },
          data: { status: 'COMPLETED' },
        });
        await ContractService.syncWithBooking(tx, updated.bookingId, 'COMPLETED');
      }
    }
    return updated;
  }
}
