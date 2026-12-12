import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { createClient } from 'redis';
import type { EventListing } from './listings.service';

@Injectable()
export class ListingCache implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ListingCache.name);
  private client?: ReturnType<typeof createClient>;

  onModuleInit(): void {
    const url = process.env.DISCOVERY_REDIS_URL?.trim();
    if (!url) return;

    try {
      const client = createClient({ url, disableOfflineQueue: true, socket: { connectTimeout: 500 } });
      client.on('error', () => this.logger.debug('Discovery Redis connection unavailable.'));
      this.client = client;
      void client.connect().catch(() => this.logger.debug('Discovery Redis connection closed.'));
    } catch {
      this.logger.warn('Invalid Discovery Redis configuration. Using PostgreSQL for reads.');
    }
  }

  onModuleDestroy(): void {
    if (this.client?.isOpen) this.client.destroy();
  }

  async read(key: string): Promise<EventListing[] | null> {
    if (!this.client?.isReady) return null;
    const raw = await this.client.withCommandOptions({ abortSignal: AbortSignal.timeout(250) }).get(key);
    const value: unknown = raw === null ? null : JSON.parse(raw);
    return Array.isArray(value) ? value : null;
  }

  async write(key: string, listings: EventListing[], ttl: number): Promise<void> {
    if (!this.client?.isReady) return;
    await this.client.sendCommand(['SET', key, JSON.stringify(listings), 'EX', String(ttl)],
      { abortSignal: AbortSignal.timeout(250) });
  }
}
