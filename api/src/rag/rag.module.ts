import { Module } from '@nestjs/common';
import { ProvidersModule } from '../providers/providers.module.js';
import { RagController } from './rag.controller.js';

@Module({
  imports: [ProvidersModule],
  controllers: [RagController],
})
export class RagModule {}
