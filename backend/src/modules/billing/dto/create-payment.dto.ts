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
