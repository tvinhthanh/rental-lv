import { IsOptional, IsString, IsNumber, IsBoolean, IsUrl, Max, MaxLength, Min } from 'class-validator';

export class CreateSettingsDto {
    @IsOptional()
    @IsString()
    googleMapsApiKey?: string;

    @IsOptional()
    @IsString()
    cloudinaryApiKey?: string;

    @IsOptional()
    @IsString()
    cloudinaryCloudName?: string;

    @IsOptional()
    @IsString()
    cloudinaryUploadPreset?: string;

    @IsOptional()
    @IsNumber()
    itemsPerPage?: number;

    @IsOptional()
    @IsBoolean()
    showIcons?: boolean;

    @IsOptional()
    @IsString()
    defaultLanguage?: string;

    @IsOptional()
    @IsString()
    smtpHost?: string;

    @IsOptional()
    @IsString()
    smtpPort?: string;

    @IsOptional()
    @IsString()
    smtpUser?: string;

    @IsOptional()
    @IsString()
    smtpPassword?: string;

    @IsOptional()
    @IsString()
    smtpFromEmail?: string;

    @IsOptional()
    @IsUrl()
    facebookUrl?: string;

    @IsOptional()
    @IsUrl()
    instagramUrl?: string;

    @IsOptional()
    @IsUrl()
    youtubeUrl?: string;

    @IsOptional()
    @IsString()
    siteName?: string;

    @IsOptional()
    @IsString()
    siteDescription?: string;

    @IsOptional()
    @IsString()
    siteLogo?: string;

    @IsOptional()
    @IsString()
    favicon?: string;

    @IsOptional()
    @IsString()
    aboutContent?: string;

    @IsOptional()
    @IsString()
    termsContent?: string;

    @IsOptional()
    @IsString()
    privacyContent?: string;

    @IsOptional()
    @IsString()
    refundContent?: string;

    @IsOptional()
    @IsString()
    contactContent?: string;

    // Contract: Party A as printed on every rental contract, the default terms and deposit share.
    @IsOptional() @IsString() @MaxLength(200) companyName?: string;
    @IsOptional() @IsString() @MaxLength(300) companyAddress?: string;
    @IsOptional() @IsString() @MaxLength(30) companyPhone?: string;
    @IsOptional() @IsString() @MaxLength(120) companyEmail?: string;
    @IsOptional() @IsString() @MaxLength(30) companyTaxCode?: string;
    @IsOptional() @IsString() @MaxLength(120) companyRepresentative?: string;
    @IsOptional() @IsString() @MaxLength(120) companyRepresentativeTitle?: string;
    @IsOptional() @IsString() @MaxLength(20000) contractTerms?: string;
    @IsOptional() @IsNumber() @Min(0) @Max(100) contractDepositPercent?: number;
}
