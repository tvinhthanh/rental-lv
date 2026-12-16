import { Injectable, BadRequestException, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';
import { PrismaService } from '@/prisma/prisma.service';
import { BillingService } from '../billing/billing.service';

/** Stripe zero-decimal currencies: the amount is already in the smallest unit (no ×100). */
const ZERO_DECIMAL = new Set(['vnd', 'jpy', 'krw', 'clp', 'pyg', 'ugx', 'xaf', 'xof', 'bif', 'djf', 'gnf', 'kmf', 'mga', 'rwf', 'vuv', 'xpf']);
const toMinor = (amount: number, currency: string) => Math.round(ZERO_DECIMAL.has(currency) ? amount : amount * 100);
const fromMinor = (amount: number, currency: string) => (ZERO_DECIMAL.has(currency) ? amount : amount / 100);

@Injectable()
export class PaymentGatewayService {
  private readonly logger = new Logger(PaymentGatewayService.name);
  private stripe: Stripe | null = null;

  constructor(
    private configService: ConfigService,
    private prisma: PrismaService,
    private billing: BillingService,
  ) {
    const stripeSecretKey = this.configService.get<string>('STRIPE_SECRET_KEY');
    if (!stripeSecretKey) {
      this.logger.warn('STRIPE_SECRET_KEY not found in environment variables');
    } else {
      this.stripe = new Stripe(stripeSecretKey, { apiVersion: '2026-02-25.clover' as any });
    }
  }

  /** Success handlers for payment intents that are not invoice payments (metadata.kind). */
  private handlers = new Map<string, (p: { metadata: Record<string, string>; amount: number; paymentIntentId: string }) => Promise<void>>();

  onPaymentSucceeded(kind: string, handler: (p: { metadata: Record<string, string>; amount: number; paymentIntentId: string }) => Promise<void>) {
    this.handlers.set(kind, handler);
  }

  /** A placeholder key such as "your-stripe-secret-key" counts as not configured. */
  isConfigured() {
    return !!this.stripe && (this.configService.get<string>('STRIPE_SECRET_KEY') ?? '').startsWith('sk_');
  }

  /** Generic intent for any server-priced purchase; the caller routes the webhook via metadata.kind. */
  async createIntent(opts: { amount: number; currency?: string; description: string; metadata: Record<string, string> }) {
    if (!this.isConfigured()) throw new BadRequestException('Stripe is not configured');
    const currency = (opts.currency ?? 'vnd').toLowerCase();
    return this.client.paymentIntents.create({
      amount: toMinor(opts.amount, currency),
      currency,
      metadata: opts.metadata,
      description: opts.description,
      automatic_payment_methods: { enabled: true },
    });
  }

  /** Best effort: an intent that already succeeded or was cancelled cannot be cancelled again. */
  async cancelIntent(id: string) {
    if (!this.isConfigured()) return;
    try {
      await this.client.paymentIntents.cancel(id);
    } catch (err: any) {
      this.logger.warn(`Could not cancel payment intent ${id}: ${err?.message ?? err}`);
    }
  }

  private get client(): Stripe {
    if (!this.stripe || !this.isConfigured()) throw new BadRequestException('Stripe is not configured');
    return this.stripe;
  }

  /**
   * Tạo Payment Intent cho số tiền còn nợ của hoá đơn (tính ở server).
   * `amount` chỉ để trả một phần và không được vượt quá số còn nợ.
   */
  async createPaymentIntent(invoiceId: string, amount: number | undefined) {
    const stripe = this.client;
    // Invoices are in VND. The currency used to come from the request body, so an intent could be
    // created in another currency while the webhook still booked the amount as VND.
    const currency = 'vnd';

    const invoice = await this.prisma.invoice.findUnique({ where: { id: invoiceId } });
    if (!invoice) throw new NotFoundException('Invoice not found');
    if (invoice.status === 'PAID' || invoice.status === 'CANCELLED') {
      throw new BadRequestException(`Invoice is ${invoice.status}`);
    }

    await this.retirePendingIntents(invoiceId);

    const outstanding = invoice.totalAmount - (await this.billing.paidAmount(this.prisma, invoiceId));
    if (outstanding <= 0) throw new BadRequestException('Nothing left to pay');
    const charge = amount ?? outstanding;
    if (!(charge > 0) || charge > outstanding) {
      throw new BadRequestException(`Amount must be between 1 and ${outstanding}`);
    }

    const paymentIntent = await stripe.paymentIntents.create({
      amount: toMinor(charge, currency),
      currency,
      metadata: { kind: 'invoice', invoiceId, bookingId: invoice.bookingId, customerId: invoice.customerId, invoiceNo: invoice.invoiceNo },
      description: `Thanh toán hóa đơn ${invoice.invoiceNo}`,
      automatic_payment_methods: { enabled: true },
    });

    await this.prisma.payment.create({
      data: {
        invoiceId,
        method: 'STRIPE',
        amount: charge,
        referenceNo: paymentIntent.id,
        status: 'PENDING',
        note: `Stripe Payment Intent: ${paymentIntent.id}`,
      },
    });

    return { clientSecret: paymentIntent.client_secret, paymentIntentId: paymentIntent.id, amount: charge };
  }

  /**
   * Before a new intent: the outstanding amount only counts SUCCESS payments, so every earlier
   * intent still PENDING could be paid as well and the invoice charged twice. Intents the customer
   * already paid (or is paying) block a new one; unpaid ones are cancelled at Stripe and here.
   */
  private async retirePendingIntents(invoiceId: string) {
    const pending = await this.prisma.payment.findMany({
      where: { invoiceId, method: 'STRIPE', status: 'PENDING', referenceNo: { not: null } },
      select: { id: true, referenceNo: true },
    });
    for (const p of pending) {
      const pi = await this.client.paymentIntents.retrieve(p.referenceNo!);
      if (['succeeded', 'processing', 'requires_capture'].includes(pi.status)) {
        throw new BadRequestException('A payment for this invoice is already being processed. Please wait a moment and reload.');
      }
      if (pi.status !== 'canceled') await this.cancelIntent(pi.id);
      await this.prisma.payment.updateMany({ where: { id: p.id, status: 'PENDING' }, data: { status: 'CANCELLED' } });
    }
  }

  async verifyWebhook(signature: string, body: string): Promise<Stripe.Event> {
    const stripe = this.client;
    const webhookSecret = this.configService.get<string>('STRIPE_WEBHOOK_SECRET');
    if (!webhookSecret) throw new BadRequestException('STRIPE_WEBHOOK_SECRET not configured');

    try {
      return stripe.webhooks.constructEvent(body, signature, webhookSecret);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Unknown error';
      throw new BadRequestException(`Webhook signature verification failed: ${errorMessage}`);
    }
  }

  async handleWebhookEvent(event: Stripe.Event) {
    switch (event.type) {
      case 'payment_intent.succeeded':
        return this.handlePaymentSuccess(event.data.object as Stripe.PaymentIntent);
      case 'payment_intent.payment_failed':
        return this.handlePaymentFailed(event.data.object as Stripe.PaymentIntent);
      case 'charge.refunded':
        return this.handleRefund(event.data.object as Stripe.Charge);
      default:
        this.logger.debug(`Unhandled event type: ${event.type}`);
    }
  }

  /**
   * Idempotent: only a PENDING row moves to SUCCESS, so a webhook delivered twice is counted once.
   * The stored amount is what Stripe actually received.
   */
  private async handlePaymentSuccess(pi: Stripe.PaymentIntent) {
    const kind = pi.metadata?.kind;
    if (kind && kind !== 'invoice') {
      const handler = this.handlers.get(kind);
      if (!handler) {
        this.logger.error(`No handler for payment kind "${kind}" (intent ${pi.id})`);
        return;
      }
      return handler({ metadata: pi.metadata, amount: fromMinor(pi.amount_received, pi.currency), paymentIntentId: pi.id });
    }

    const invoiceId = pi.metadata?.invoiceId;
    if (!invoiceId) {
      this.logger.error(`Invoice ID missing in payment intent ${pi.id} metadata`);
      return;
    }

    const received = fromMinor(pi.amount_received, pi.currency);
    const overpaid = await this.prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.findUnique({ where: { id: invoiceId } });
      const paidBefore = await this.billing.paidAmount(tx, invoiceId);
      // Payment rows we never created (or already handled) are not counted again. A CANCELLED row
      // is an intent we tried to cancel that the customer managed to pay anyway: count it too.
      const { count } = await tx.payment.updateMany({
        where: { referenceNo: pi.id, status: { in: ['PENDING', 'CANCELLED'] } },
        data: { status: 'SUCCESS', paidAt: new Date(), amount: received },
      });
      if (!count) return 0;
      await this.billing.recalcInvoiceTotals(invoiceId, tx);
      if (!invoice || invoice.status === 'CANCELLED') return received;
      return Math.max(0, Math.min(received, paidBefore + received - invoice.totalAmount));
    });

    // Last line of defence against charging twice: give back whatever went over the amount due.
    // The charge.refunded webhook then records the refund as a negative payment.
    if (overpaid > 0) {
      this.logger.warn(`Invoice ${invoiceId} overpaid by ${overpaid} via ${pi.id}; refunding the excess`);
      try {
        await this.client.refunds.create({ payment_intent: pi.id, amount: toMinor(overpaid, pi.currency) });
      } catch (err: any) {
        this.logger.error(`Automatic refund of ${overpaid} for ${pi.id} failed: ${err?.message ?? err}. Refund it by hand.`);
      }
    }
  }

  private async handlePaymentFailed(pi: Stripe.PaymentIntent) {
    await this.prisma.payment.updateMany({
      where: { referenceNo: pi.id, status: 'PENDING' },
      data: { status: 'FAILED' },
    });
  }

  /**
   * Records each Stripe refund as a negative SUCCESS payment (once per refund id),
   * so the paid total and invoice status reflect the money given back.
   */
  private async handleRefund(charge: Stripe.Charge) {
    const piId = typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id;
    if (!piId) return;
    const original = await this.prisma.payment.findFirst({ where: { referenceNo: piId, method: 'STRIPE' } });
    if (!original) return;

    const refunds = charge.refunds?.data ?? [];
    await this.prisma.$transaction(async (tx) => {
      let added = 0;
      for (const r of refunds) {
        if (r.status !== 'succeeded') continue;
        const exists = await tx.payment.findFirst({ where: { referenceNo: r.id }, select: { id: true } });
        if (exists) continue;
        await tx.payment.create({
          data: {
            invoiceId: original.invoiceId,
            method: 'STRIPE_REFUND',
            amount: -fromMinor(r.amount, r.currency),
            referenceNo: r.id,
            status: 'SUCCESS',
            note: `Stripe refund for ${piId}`,
          },
        });
        added++;
      }
      if (added) await this.billing.recalcInvoiceTotals(original.invoiceId, tx);
    });
  }

  async getPaymentIntent(paymentIntentId: string) {
    return this.client.paymentIntents.retrieve(paymentIntentId);
  }

  /** Refund (admin). The DB is updated when Stripe confirms via the charge.refunded webhook. */
  async createRefund(paymentId: string, amount?: number) {
    const stripe = this.client;
    const payment = await this.prisma.payment.findUnique({ where: { id: paymentId } });
    if (!payment || !payment.referenceNo || payment.method !== 'STRIPE' || payment.status !== 'SUCCESS') {
      throw new BadRequestException('Only successful Stripe payments can be refunded');
    }
    if (amount !== undefined && !(amount > 0 && amount <= payment.amount)) {
      throw new BadRequestException(`Refund amount must be between 1 and ${payment.amount}`);
    }

    const pi = await stripe.paymentIntents.retrieve(payment.referenceNo);
    return stripe.refunds.create({
      payment_intent: payment.referenceNo,
      amount: amount !== undefined ? toMinor(amount, pi.currency) : undefined,
    });
  }
}
