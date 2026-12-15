import { IsNumber, IsOptional, IsPositive, IsString } from 'class-validator';

export class RefundDepositDto {
    @IsNumber()
    @IsPositive()
    amount!: number;

    @IsOptional()
    @IsString()
    note?: string;
}
