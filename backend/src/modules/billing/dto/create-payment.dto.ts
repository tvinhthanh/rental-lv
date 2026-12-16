import { OmitType } from '@nestjs/swagger';
import { IsNumber, IsOptional, IsPositive, IsString } from 'class-validator';

export class CreatePaymentDto {
    @IsString()
    invoiceId!: string;

    @IsString()
    method!: string;

    @IsNumber()

    @IsPositive()
    amount!: number;

    @IsOptional()
    @IsString()
    referenceNo?: string;

    @IsOptional()
    @IsString()
    note?: string;
}

/** Cash desk: the method is always CASH, so the client does not send it. */
export class CreateCashPaymentDto extends OmitType(CreatePaymentDto, ['method'] as const) { }
