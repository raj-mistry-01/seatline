import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';

@Injectable()
export class TicketingDatabase implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TicketingDatabase.name);
  private pool?: Pool;

  query<Row extends QueryResultRow>(sql: string, parameters: unknown[]): Promise<QueryResult<Row>> {
    return this.connectedPool.query<Row>(sql, parameters);
  }

  connect(): Promise<PoolClient> {
    return this.connectedPool.connect();
  }

  private get connectedPool(): Pool {
    if (!this.pool) {
      throw new Error('Ticketing database is unavailable.');
    }
    return this.pool;
  }

  async onModuleInit(): Promise<void> {
    const connectionString = process.env.TICKETING_DATABASE_URL;
    if (!connectionString) {
      throw new Error('Set TICKETING_DATABASE_URL before starting Ticketing.');
    }

    const pool = new Pool({ connectionString, connectionTimeoutMillis: 3000 });
    pool.on('error', () => this.logger.error('An idle Ticketing database connection failed.'));
    this.pool = pool;

    try {
      const { rows: [database] } = await pool.query<{ name: string; schema_ready: boolean }>(
        `SELECT current_database() AS name,
                to_regclass('events') IS NOT NULL
                AND to_regclass('bookings') IS NOT NULL
                AND to_regclass('outbox_events') IS NOT NULL AS schema_ready`,
      );
      if (database.name === 'ticketing_test' || !database.schema_ready) {
        throw new Error('Expected a Ticketing runtime database with the schema applied.');
      }
    } catch {
      await this.onModuleDestroy();
      throw new Error('Check TICKETING_DATABASE_URL and apply the Ticketing SQL scripts to the runtime database.');
    }
  }

  async onModuleDestroy(): Promise<void> {
    const pool = this.pool;
    this.pool = undefined;
    await pool?.end();
  }
}

export async function inTicketingTransaction<T>(
  database: Pick<TicketingDatabase, 'connect'>,
  operation: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await database.connect();
  let discardClient = false;
  try {
    await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    const result = await operation(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      discardClient = true;
    }
    throw error;
  } finally {
    client.release(discardClient);
  }
}
