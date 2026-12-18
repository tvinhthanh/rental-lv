import { IsIn, IsNumberString, IsOptional, IsString } from 'class-validator';
import { ROLES } from '@/common/access/access';

export class UserQueryDto {
    @IsOptional()
    @IsString()
    search?: string;

    @IsOptional()
    @IsIn(ROLES)
    role?: string;

    @IsOptional()
    isActive?: string; // 'true' | 'false'

    @IsOptional()
    @IsNumberString()
    page?: string;

    @IsOptional()
    @IsNumberString()
    limit?: string;
}
