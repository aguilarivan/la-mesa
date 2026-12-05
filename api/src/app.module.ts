import { Module } from '@nestjs/common';
import { CoreModule } from './core.module.js';
import { LiveModule } from './live/live.module.js';
import { OralModule } from './oral/oral.module.js';
import { PdfModule } from './pdf/pdf.module.js';
import { ProvidersModule } from './providers/providers.module.js';
import { RagModule } from './rag/rag.module.js';
import { VoiceModule } from './voice/voice.module.js';

@Module({
  imports: [
    CoreModule,
    ProvidersModule,
    OralModule,
    RagModule,
    VoiceModule,
    LiveModule,
    PdfModule,
  ],
})
export class AppModule {}
