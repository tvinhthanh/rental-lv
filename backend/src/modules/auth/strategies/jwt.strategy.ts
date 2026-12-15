import { PrismaService } from '@/prisma/prisma.service';
import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { jwtSecret } from '@/common/auth/jwt-secret';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
    constructor(private prisma: PrismaService) {
        super({
            jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
            ignoreExpiration: false,
            secretOrKey: jwtSecret()
        });
    }

    async validate(payload: { sub: string; email: string; role: string; type?: string }) {
        // Only plain access tokens authenticate requests (e.g. password-reset tokens carry a type).
        if (payload.type) return null;

        const user = await this.prisma.user.findUnique({
            where: { id: payload.sub }
        });

        if (!user || !user.isActive) {
            return null;
        }

        // object này sẽ gắn vào req.user
        return {
            id: user.id,
            email: user.email,
            role: user.role
        };
    }
}
