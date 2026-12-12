import type { INestApplication, LoggerService } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

import { AppModule } from './app.module.js';
import type { Config } from './config.js';

/**
 * Monta a aplicação NestJS sem a pôr à escuta (usada pelo main.ts, pelos testes e pela geração do OpenAPI).
 * Não abre ligações à base de dados: isso só acontece no init (ou no listen), quando a camada da base de
 * dados verifica que o papel não ignora o RLS, e depois na primeira consulta.
 */
export async function createApp(
  config: Pick<Config, 'databaseUrl'>,
  logger?: LoggerService,
): Promise<INestApplication> {
  return NestFactory.create(AppModule.forRoot(config), logger ? { logger } : {});
}
