import { Type } from 'class-transformer';
import { IsIn, IsInt, IsMongoId, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class ListContractsQuery {
    @IsOptional()
    @IsIn(['DRAFT', 'SIGNED', 'COMPLETED', 'CANCELLED'])
    status?: string;

    @IsOptional()
    @IsMongoId()
    branchId?: string;

    /** Contract no., booking code, customer name or phone, licence plate. */
    @IsOptional()
    @IsString()
    @MaxLength(100)
    search?: string;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    page?: number;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(100)
    limit?: number;
}
