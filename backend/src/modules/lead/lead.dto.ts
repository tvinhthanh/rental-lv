import { IsDateString, IsEmail, IsIn, IsMongoId, IsOptional, IsString, Length, MaxLength } from 'class-validator';

export const LEAD_STATUSES = ['NEW', 'CONTACTED', 'CONVERTED', 'LOST'] as const;

/** Public "call me back" form. */
export class CreateLeadDto {
    @IsString()
    @Length(2, 100)
    fullName!: string;

    /** Vietnamese mobile, any formatting: 0912 345 678, +84912345678 … (checked in the service). */
    @IsString()
    @Length(9, 20)
    phone!: string;

    @IsOptional()
    @IsEmail()
    @MaxLength(120)
    email?: string;

    @IsOptional()
    @IsString()
    @MaxLength(500)
    note?: string;

    @IsOptional()
    @IsMongoId()
    vehicleId?: string;

    @IsOptional()
    @IsDateString()
    preferredDate?: string;

    /** Honeypot: hidden in the form, so only bots fill it. */
    @IsOptional()
    @IsString()
    website?: string;
}

export class UpdateLeadDto {
    @IsOptional()
    @IsIn(['CONTACTED', 'LOST'])
    status?: 'CONTACTED' | 'LOST';

    @IsOptional()
    @IsString()
    @MaxLength(1000)
    contactNote?: string;
}

export class LeadQueryDto {
    /** Comma list of statuses */
    @IsOptional()
    @IsString()
    status?: string;

    @IsOptional()
    @IsMongoId()
    branchId?: string;

    @IsOptional()
    @IsString()
    @MaxLength(50)
    search?: string;

    @IsOptional()
    @IsString()
    page?: string;

    @IsOptional()
    @IsString()
    limit?: string;
}
