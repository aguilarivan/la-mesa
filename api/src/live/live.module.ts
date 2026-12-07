import { Module } from '@nestjs/common';
import { ProvidersModule } from '../providers/providers.module.js';
import { GeminiLiveService } from './gemini-live.service.js';
import { LiveController } from './live.controller.js';
import { LiveService } from './live.service.js';

@Module({
  imports: [ProvidersModule],
  controllers: [LiveController],
  providers: [LiveService, GeminiLiveService],
})
export class LiveModule {}
