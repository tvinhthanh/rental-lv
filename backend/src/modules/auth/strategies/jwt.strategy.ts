import { PrismaService } from '@/prisma/prisma.service';
import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { jwtSecret } from '@/common/auth/jwt-secret';
import { AccessTokenPayload, resolveAuthUser } from '../auth-user';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
    constructor(private prisma: PrismaService) {
        super({
            jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
            ignoreExpiration: false,
            secretOrKey: jwtSecret()
        });
    }

    /**
     * Only plain access tokens authenticate (password-reset tokens carry a type). The user is re-read
     * from the DB: deactivated users, employees without an ACTIVE profile and tokens issued before the
     * last password change are refused (see resolveAuthUser).
     */
    async validate(payload: AccessTokenPayload) {
        const user = await resolveAuthUser(this.prisma, payload);
        if (!user) return null;

        // object này sẽ gắn vào req.user
        return {
            id: user.id,
            email: user.email,
            role: user.role
        };
    }
}
