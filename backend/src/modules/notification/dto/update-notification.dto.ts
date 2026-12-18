import { IsIn, IsOptional } from 'class-validator';

export class UpdateNotificationDto {
    @IsOptional()
    @IsIn(['UNREAD', 'READ'])
    status?: string;
}
