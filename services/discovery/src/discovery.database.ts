import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Pool, QueryResultRow } from 'pg';

@Injectable()
export class DiscoveryDatabase implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DiscoveryDatabase.name);
  private pool?: Pool;

  query<Row extends QueryResultRow>(sql: string, parameters: unknown[]) {
    if (!this.pool) throw new Error('Discovery database is unavailable.');
    return this.pool.query<Row>(sql, parameters);
  }

  async onModuleInit(): Promise<void> {
    const connectionString = process.env.DISCOVERY_DATABASE_URL;
    if (!connectionString) {
      throw new Error('Set DISCOVERY_DATABASE_URL before starting Discovery.');
    }

    const pool = new Pool({ connectionString, connectionTimeoutMillis: 3000 });
    pool.on('error', () => this.logger.error('An idle Discovery database connection failed.'));
    this.pool = pool;

    try {
      const { rows: [target] } = await pool.query<{ name: string; can_read: boolean; can_write: boolean }>(
        `SELECT current_database() AS name,
                has_table_privilege(to_regclass('public.event_listings'), 'SELECT') AS can_read,
                has_table_privilege(to_regclass('public.event_listings'), 'INSERT, UPDATE, DELETE, TRUNCATE') AS can_write`,
      );
      if (target.name === 'discovery_test' || target.can_read !== true || target.can_write !== false) {
        throw new Error('Expected a Discovery runtime role with read-only access to event_listings.');
      }
    } catch {
      await this.onModuleDestroy();
      throw new Error('Check DISCOVERY_DATABASE_URL, the Discovery schema, and the runtime role permissions.');
    }
  }

  async onModuleDestroy(): Promise<void> {
    const pool = this.pool;
    this.pool = undefined;
    await pool?.end();
  }
}
