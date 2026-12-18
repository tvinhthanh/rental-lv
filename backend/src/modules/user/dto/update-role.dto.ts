import { IsIn } from 'class-validator';
import { ROLES } from '@/common/access/access';

export class UpdateRoleDto {
    @IsIn(ROLES)
    role!: string;
}
