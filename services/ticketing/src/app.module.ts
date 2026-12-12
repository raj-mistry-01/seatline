import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AdminGuard } from './auth/admin.guard';
import { IdentityTokenVerifier } from './auth/identity-token.verifier';
import { EventsController } from './controllers/events.controller';
import { EventsService } from './services/events.service';
import { TicketingDatabase } from './ticketing.database';

@Module({
  imports: [JwtModule.register({})],
  controllers: [EventsController],
  providers: [TicketingDatabase, EventsService, AdminGuard, IdentityTokenVerifier],
})
export class AppModule {}
