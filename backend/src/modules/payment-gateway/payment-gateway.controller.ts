import { Body, Controller, Post, Get, Param, Headers, RawBodyRequest, Req } from '@nestjs/common';
import { PaymentGatewayService } from './payment-gateway.service';
import { Request } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AccessService, AuthUser } from '@/common/access/access';
import { AdminOnly, Authenticated, Staff } from '@/common/access/decorators';

@Controller('payment-gateway')
export class PaymentGatewayController {
  constructor(
    private paymentGatewayService: PaymentGatewayService,
    private access: AccessService,
  ) { }

  /**
   * Tạo Stripe Payment Intent cho phần còn nợ của hoá đơn.
   * `amount` (tuỳ chọn) chỉ dùng để trả một phần; không thể vượt quá số còn nợ.
   */
  @Post('stripe/create-intent')
  @Authenticated()
  async createPaymentIntent(
    @Body() body: { invoiceId: string; amount?: number; currency?: string },
    @CurrentUser() user: AuthUser,
  ) {
    await this.access.assertOwnsInvoice(user, body.invoiceId);
    return this.paymentGatewayService.createPaymentIntent(body.invoiceId, body.amount, body.currency || 'vnd');
  }

  /** Webhook endpoint cho Stripe (xác thực bằng chữ ký, không dùng JWT). */
  @Post('stripe/webhook')
  async handleWebhook(
    @Headers('stripe-signature') signature: string,
    @Req() req: RawBodyRequest<Request>,
  ) {
    const event = await this.paymentGatewayService.verifyWebhook(signature, req.rawBody?.toString() || '');
    await this.paymentGatewayService.handleWebhookEvent(event);
    return { received: true };
  }

  @Get('stripe/payment-intent/:id')
  @Staff()
  async getPaymentIntent(@Param('id') id: string) {
    return this.paymentGatewayService.getPaymentIntent(id);
  }

  @Post('stripe/refund')
  @AdminOnly()
  async createRefund(@Body() body: { paymentId: string; amount?: number }) {
    return this.paymentGatewayService.createRefund(body.paymentId, body.amount);
  }
}
