import { applyDecorators, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '@/modules/auth/guards/jwt-auth.guard';
import { RolesGuard } from '@/modules/auth/guards/roles.guard';
import { Roles } from '@/modules/auth/decorators/roles.decorator';
import { STAFF_ROLES } from './access';

/** Any logged-in user. */
export const Authenticated = () => UseGuards(JwtAuthGuard);
/** ADMIN or EMPLOYEE. */
export const Staff = () => applyDecorators(UseGuards(JwtAuthGuard, RolesGuard), Roles(...STAFF_ROLES));
/** ADMIN only. */
export const AdminOnly = () => applyDecorators(UseGuards(JwtAuthGuard, RolesGuard), Roles('ADMIN'));
