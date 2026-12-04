import { Module } from '@nestjs/common';
import { ProvidersModule } from '../providers/providers.module.js';
import { VoiceController } from './voice.controller.js';

@Module({
  imports: [ProvidersModule],
  controllers: [VoiceController],
})
export class VoiceModule {}
