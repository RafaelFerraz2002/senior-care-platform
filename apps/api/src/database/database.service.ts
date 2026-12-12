import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';

export const DATABASE_POOL = Symbol('DATABASE_POOL');

const TIMEOUT_MS = 2000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A transação do Drizzle que o `withOrganizacao` entrega, já com a organização posta. */
export type Transaction = Parameters<Parameters<NodePgDatabase['transaction']>[0]>[0];

/** O `withOrganizacao` recusou-se a correr: faltou a organização, ou não era um UUID. */
export class MissingOrganizacaoError extends Error {
  constructor() {
    super('withOrganizacao sem organização válida: recusado antes de tocar na base de dados.');
    this.name = 'MissingOrganizacaoError';
  }
}

/** Cria a pool da API. A pool é preguiçosa: não abre ligações até haver a primeira consulta. */
export function createPool(databaseUrl: string): pg.Pool {
  return new pg.Pool({
    connectionString: databaseUrl,
    connectionTimeoutMillis: TIMEOUT_MS,
    query_timeout: TIMEOUT_MS,
  });
}

/**
 * Único sítio da API que fala com o Postgres (o `pg` e o driver do Drizzle não são importados noutro
 * lado). Todo o acesso a dados da organização passa pelo `withOrganizacao` (ADR-002, multi-organização):
 * a pool e a instância do Drizzle não saem daqui.
 */
@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);
  private readonly db: NodePgDatabase;

  constructor(@Inject(DATABASE_POOL) private readonly pool: pg.Pool) {
    this.db = drizzle(pool);
    // Sem este handler, uma ligação inativa que caia (base de dados em baixo) deitava o processo abaixo.
    // Só se regista o código do erro: a mensagem pode trazer o anfitrião ou o utilizador.
    this.pool.on('error', (error: Error & { code?: string }) => {
      this.logger.warn(`Ligação à base de dados perdida (${error.code ?? 'sem código'})`);
    });
  }

  /**
   * Corre `fn` numa transação em que o Postgres só deixa ver e gravar linhas da organização dada (RLS).
   * A organização fica só nessa transação (`set_config(…, true)`): a ligação volta limpa à pool,
   * mesmo quando `fn` lança um erro (e então faz rollback).
   */
  async withOrganizacao<T>(organizacaoId: string, fn: (tx: Transaction) => Promise<T>): Promise<T> {
    if (typeof organizacaoId !== 'string' || !UUID.test(organizacaoId)) {
      throw new MissingOrganizacaoError();
    }
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`SELECT set_config('app.organizacao_id', ${organizacaoId}, true)`);
      return fn(tx);
    });
  }

  /** `SELECT 1` com timeout de 2 s. Devolve `false` em vez de lançar erro. */
  async checkConnection(): Promise<boolean> {
    try {
      await this.pool.query('SELECT 1');
      return true;
    } catch {
      return false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
