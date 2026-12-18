import { IsIn, IsNotEmpty, IsOptional, IsString, IsDateString } from 'class-validator';
import { SETTABLE_STATUSES } from '../campaign-status';

export class CreateMarketingCampaignDto {
    @IsNotEmpty()
    @IsString()
    name!: string;

    @IsNotEmpty()
    @IsString()
    segmentId!: string;

    @IsNotEmpty()
    @IsString()
    templateId!: string;

    /** DRAFT, SCHEDULED (needs a future scheduledAt) or CANCELLED; RUNNING/COMPLETED/FAILED are set by the server. */
    @IsOptional()
    @IsIn(SETTABLE_STATUSES)
    status?: string;

    @IsOptional()
    @IsDateString()
    scheduledAt?: string;
}

