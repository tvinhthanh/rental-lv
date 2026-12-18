import { ExecutionContext, Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/**
 * Lets everyone through but reads the token when there is a valid one, so a public route can
 * show staff more than anonymous visitors. A missing or bad token just means "anonymous".
 */
@Injectable()
export class OptionalJwtAuthGuard extends AuthGuard('jwt') {
    async canActivate(context: ExecutionContext) {
        try {
            await super.canActivate(context);
        } catch {
            context.switchToHttp().getRequest().user = null;
        }
        return true;
    }

    handleRequest(_err: unknown, user: any) {
        return user || null;
    }
}
