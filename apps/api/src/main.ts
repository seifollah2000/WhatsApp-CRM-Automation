import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { env, corsOrigins } from './config/env';
import { QueueService } from './infrastructure/queue/queue.service';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    bufferLogs: true,
    rawBody: true,
  });

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cookieParser());
  app.enableCors({
    origin: corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-CSRF-Token',
      'X-Tenant-Id',
      'X-Request-Id',
    ],
  });
  app.setGlobalPrefix(env.API_PREFIX);

  const config = new DocumentBuilder()
    .setTitle('WhatsApp CRM & Automation API')
    .setDescription('Self-hosted multi-tenant WhatsApp CRM & Automation platform')
    .setVersion('1.0.0')
    .addBearerAuth()
    .addCookieAuth('wa_refresh')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup(`${env.API_PREFIX}/docs`, app, document);

  const port = env.PORT;
  await app.listen(port);
  const logger = new Logger('Bootstrap');
  logger.log(`API listening on http://localhost:${port}/${env.API_PREFIX}`);
  logger.log(`Swagger on http://localhost:${port}/${env.API_PREFIX}/docs`);
  const queueService = app.get(QueueService);
  void queueService;
}

bootstrap();
