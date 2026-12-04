import { Controller, Get, Header } from '@nestjs/common';
import { ProviderRegistry } from './provider-registry.service.js';

@Controller('ai')
export class StatusController {
  constructor(private readonly registry: ProviderRegistry) {}

  /** Qué perfiles hay, qué proveedores están listos y adónde van los datos. */
  @Get('status')
  @Header('Cache-Control', 'no-store')
  status() {
    return this.registry.status();
  }
}
