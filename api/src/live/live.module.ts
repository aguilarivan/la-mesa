import { Module } from '@nestjs/common';
import { ProvidersModule } from '../providers/providers.module.js';
import { LiveController } from './live.controller.js';
import { LiveService } from './live.service.js';

@Module({
  imports: [ProvidersModule],
  controllers: [LiveController],
  providers: [LiveService],
})
export class LiveModule {}
