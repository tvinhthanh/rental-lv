import { IsNumber, IsOptional, IsPositive, IsString } from 'class-validator';

export class CreateSurchargeDto {
    @IsString()
    invoiceId!: string;

    @IsString()
    name!: string;

    @IsOptional()
    @IsString()
    reason?: string;

    @IsNumber()

    @IsPositive()
    amount!: number;
}
