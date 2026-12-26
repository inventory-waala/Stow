import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import helmet from 'helmet';
import { ConfigService } from '@nestjs/config';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const config = app.get(ConfigService);

  app.set('query parser', 'extended');

  // Refuse to start without the shared secret. Booting without it would leave
  // an open mail relay on a local port, able to send as the business's own
  // From address — a wrong default is worse here than a failed start.
  if (!config.get<string>('INTERNAL_API_KEY')) {
    logger.error(
      'INTERNAL_API_KEY is not set. Generate one with: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"',
    );
    await app.close();
    process.exit(1);
  }

  app.use(helmet());
  // No browser origin: this service is called by other services only, so CORS
  // stays closed rather than echoing an allowlist.
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  const port = config.get<number>('PORT') ?? 3005;
  await app.listen(port);
  logger.log(`CPMS service HTTP is running on port ${port}`);
}
bootstrap();
