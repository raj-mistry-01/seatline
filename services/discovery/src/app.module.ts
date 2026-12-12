import { Module } from '@nestjs/common';
import { DiscoveryDatabase } from './discovery.database';

@Module({ providers: [DiscoveryDatabase] })
export class AppModule {}
