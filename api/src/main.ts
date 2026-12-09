import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { configWarnings } from './config/profiles.js';
import { readEnv, SettingsService } from './config/settings.service.js';

const app = configureApp(
  await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
    logger: ['error', 'warn'],
  }),
);
const server = app.getHttpServer();
server.requestTimeout = 30_000;
server.headersTimeout = 10_000;

for (const warning of configWarnings(app.get(SettingsService).current())) {
  new Logger('.env').warn(warning);
}

const port = Number(readEnv().PORT || 4173);
await app.listen(port, '127.0.0.1');
console.log(`La Mesa · http://127.0.0.1:${port}`);
