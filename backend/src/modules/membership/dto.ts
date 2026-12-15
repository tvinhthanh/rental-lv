import { IsIn, IsInt, IsOptional, IsString } from 'class-validator';
import { MEMBERSHIP_PERIODS } from './membership.plans';

export class CheckoutMembershipDto {
    @IsIn(['PREMIUM', 'VIP'])
    tier!: 'PREMIUM' | 'VIP';

    @IsInt()
    @IsIn(MEMBERSHIP_PERIODS)
    months!: number;

    @IsIn(['STRIPE', 'CASH'])
    method!: 'STRIPE' | 'CASH';

    /** Staff only: buy on behalf of a customer. Ignored for customers. */
    @IsOptional()
    @IsString()
    customerId?: string;
}

export class MembershipOrderQueryDto {
    @IsOptional()
    @IsIn(['PENDING', 'PAID', 'CANCELLED'])
    status?: string;

    @IsOptional()
    @IsString()
    customerId?: string;

    @IsOptional()
    page?: number;

    @IsOptional()
    limit?: number;
}
