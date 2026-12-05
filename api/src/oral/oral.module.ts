import { Module } from '@nestjs/common';
import { ProvidersModule } from '../providers/providers.module.js';
import { OralController } from './oral.controller.js';
import { OralService } from './oral.service.js';

@Module({
  imports: [ProvidersModule],
  controllers: [OralController],
  providers: [OralService],
})
export class OralModule {}
