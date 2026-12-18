import { HttpAdapterHost, NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AuditInterceptor } from './interceptors/audit.interceptor';
import { AuditLogService } from './modules/audit-log/audit-log.service';
import { RedisIoAdapter } from './common/adapters/redis-io.adapter';
import { StripSecretsInterceptor } from './interceptors/strip-secrets.interceptor';
import { PrismaExceptionFilter } from './common/filters/prisma-exception.filter';
import { sanitizePaginationQuery } from './common/utils/pagination';
import { trustProxySetting } from './common/guards/rate-limit.guard';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true, // Enable raw body for Stripe webhook
  });

  // Client IP (req.ip, used by the rate limiter): X-Forwarded-For is honoured only from trusted proxies.
  // TRUST_PROXY unset/false → the socket address only (default; nothing in front of the API).
  // Behind a reverse proxy set it to the hop count ("1") or the proxy addresses ("loopback, 10.0.0.0/8").
  app.set('trust proxy', trustProxySetting(process.env.TRUST_PROXY));

  // ?page=<1 → 1, ?limit=<1 → endpoint default, ?limit above the global cap → cap (see common/utils/pagination.ts).
  app.use((req: any, _res: any, next: () => void) => {
    sanitizePaginationQuery(req.query);
    next();
  });

  // Contract signing posts two signature images (data URLs); the 100 KB default is too tight.
  app.useBodyParser('json', { limit: '1mb' });

  // Enable CORS
  app.enableCors({
    origin: ['http://localhost:3000', 'http://localhost:3001', 'http://127.0.0.1:3000', 'http://127.0.0.1:3001'],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Accept'],
  });

  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidUnknownValues: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  //  GLOBAL AUDIT LOGGER 
  const auditService = app.get(AuditLogService);
  app.useGlobalInterceptors(new AuditInterceptor(auditService), new StripSecretsInterceptor());
  app.useGlobalFilters(new PrismaExceptionFilter(app.get(HttpAdapterHost).httpAdapter));

  // Configure Socket.io Redis adapter
  const redisIoAdapter = new (RedisIoAdapter as any)(app);
  await redisIoAdapter.connectToRedis();
  app.useWebSocketAdapter(redisIoAdapter as any);

  // Swagger config
  const config = new DocumentBuilder()
    .setTitle('Rental API')
    .setDescription('Car Rental Backend API (NestJS 11 + Prisma + MongoDB)')
    .setVersion('1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document);

  await app.listen(process.env.PORT || 3001);
}
bootstrap();
