import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
  Optional,
} from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';

import { checkRole, PrivilegedRoleError } from './check-role.js';

export const DATABASE_POOL = Symbol('DATABASE_POOL');
export const DATABASE_OPTIONS = Symbol('DATABASE_OPTIONS');

export interface DatabaseOptions {
  /** Termina o processo quando a verificação adiada do papel falha. Os testes substituem-no. */
  terminate?: () => void;
}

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
export class DatabaseService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);
  private readonly db: NodePgDatabase;
  private readonly terminate: () => void;
  /** A verificação do papel: feita (ou a correr) uma só vez; volta a `undefined` se a base não responder. */
  private roleCheck: Promise<void> | undefined;

  constructor(
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @Optional() @Inject(DATABASE_OPTIONS) options: DatabaseOptions = {},
  ) {
    this.db = drizzle(pool);
    this.terminate = options.terminate ?? (() => process.exit(1));
    // Sem este handler, uma ligação inativa que caia (base de dados em baixo) deitava o processo abaixo.
    // Só se regista o código do erro: a mensagem pode trazer o anfitrião ou o utilizador.
    this.pool.on('error', (error) => {
      this.logger.warn(`Ligação à base de dados perdida (${errorCode(error)})`);
    });
  }

  /**
   * A API não arranca com um papel que ignore o RLS (superutilizador, BYPASSRLS, dono de objetos):
   * um DATABASE_URL errado desligaria o isolamento entre organizações sem nenhum teste dar por isso.
   * Se a base de dados não responder ao arranque, a API arranca na mesma (o /saude dá 503) e a
   * verificação fica para o primeiro withOrganizacao.
   */
  async onApplicationBootstrap(): Promise<void> {
    try {
      await this.verifyRole();
    } catch (error) {
      if (error instanceof PrivilegedRoleError) throw error;
      this.logger.warn(
        `Base de dados indisponível ao arrancar (${errorCode(error)}): o papel verifica-se no primeiro pedido.`,
      );
    }
  }

  /** Corre a verificação uma só vez. Se a ligação falhar, esquece-a para tentar de novo depois. */
  private verifyRole(): Promise<void> {
    this.roleCheck ??= checkRole(this.pool).catch((error: unknown) => {
      if (!(error instanceof PrivilegedRoleError)) this.roleCheck = undefined;
      throw error;
    });
    return this.roleCheck;
  }

  /** A verificação adiada: com um papel privilegiado, regista o erro e termina o processo. */
  private async ensureRoleVerified(): Promise<void> {
    try {
      await this.verifyRole();
    } catch (error) {
      if (error instanceof PrivilegedRoleError) {
        this.logger.fatal(error.message);
        this.terminate();
      }
      throw error;
    }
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
    await this.ensureRoleVerified();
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

/** Só o código do erro do pg: a mensagem pode trazer o anfitrião ou o utilizador. */
function errorCode(error: unknown): string {
  return (error as { code?: string } | undefined)?.code ?? 'sem código';
}
