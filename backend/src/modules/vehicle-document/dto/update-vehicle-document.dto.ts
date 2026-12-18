import { IsDateString, IsOptional, IsString, ValidateIf } from 'class-validator';

export class UpdateVehicleDocumentDto {
    @IsOptional()
    @IsString()
    docType?: string;

    @IsOptional()
    @IsString()
    documentName?: string;

    @IsOptional()
    @IsString()
    number?: string;

    @IsOptional()
    @IsString()
    fileUrl?: string;

    /** null or '' clears the date. */
    @IsOptional()
    @ValidateIf((_, v) => v !== '')
    @IsDateString()
    issuedAt?: string | null;

    /** null or '' clears the date. */
    @IsOptional()
    @ValidateIf((_, v) => v !== '')
    @IsDateString()
    expiresAt?: string | null;

    @IsOptional()
    @IsString()
    notes?: string;
}

