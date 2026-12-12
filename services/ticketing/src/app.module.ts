import { Module } from '@nestjs/common';
import { TicketingDatabase } from './ticketing.database';

@Module({ providers: [TicketingDatabase] })
export class AppModule {}
