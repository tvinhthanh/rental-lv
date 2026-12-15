import { ExecutionContext, Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
    /** Skip re-validation when a class-level and a method-level guard both apply (saves a user lookup). */
    canActivate(context: ExecutionContext) {
        if (context.switchToHttp().getRequest().user) return true;
        return super.canActivate(context);
    }
}
