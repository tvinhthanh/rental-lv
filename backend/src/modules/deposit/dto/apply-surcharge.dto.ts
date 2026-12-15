import { IsNumber, IsOptional, IsPositive, IsString } from 'class-validator';

export class ApplySurchargeDto {
    @IsString()
    surchargeId!: string;

    @IsNumber()

    @IsPositive()
    amount!: number;

    @IsOptional()
    @IsString()
    note?: string;
}
