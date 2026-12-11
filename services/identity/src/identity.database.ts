import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Pool, QueryResult, QueryResultRow } from 'pg';

@Injectable()
export class IdentityDatabase implements OnModuleInit, OnModuleDestroy {
  private pool?: Pool;

  query<Row extends QueryResultRow>(sql: string, parameters: unknown[]): Promise<QueryResult<Row>> {
    if (!this.pool) {
      throw new Error('Identity database is unavailable.');
    }
    return this.pool.query<Row>(sql, parameters);
  }

  async onModuleInit(): Promise<void> {
    const connectionString = process.env.IDENTITY_DATABASE_URL;
    if (!connectionString) {
      throw new Error('Set IDENTITY_DATABASE_URL before starting Identity.');
    }

    this.pool = new Pool({ connectionString, connectionTimeoutMillis: 3000 });
    try {
      const { rows } = await this.pool.query<{ database_name: string; users_table: string | null }>(
        "SELECT current_database() AS database_name, to_regclass('users') AS users_table",
      );
      if (rows[0].database_name === 'identity_test' || !rows[0].users_table) {
        throw new Error('Unexpected Identity database or missing users table.');
      }
    } catch {
      await this.onModuleDestroy();
      throw new Error('Check IDENTITY_DATABASE_URL and apply the Identity SQL scripts to the service database.');
    }
  }

  async onModuleDestroy(): Promise<void> {
    const pool = this.pool;
    this.pool = undefined;
    await pool?.end();
  }
}
