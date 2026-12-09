import { Module } from '@nestjs/common';
import { ConfigController } from './config.controller.js';
import { EnvFileService } from './env-file.service.js';

@Module({
  controllers: [ConfigController],
  providers: [EnvFileService],
})
export class ConfigModule {}
