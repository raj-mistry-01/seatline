import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AdminGuard } from './auth/admin.guard';
import { AuthenticatedGuard } from './auth/authenticated.guard';
import { IdentityTokenVerifier } from './auth/identity-token.verifier';
import { EventsController } from './controllers/events.controller';
import { BookingsController } from './controllers/bookings.controller';
import { BookingsService } from './services/bookings.service';
import { EventsService } from './services/events.service';
import { TicketingDatabase } from './ticketing.database';

@Module({
  imports: [JwtModule.register({})],
  controllers: [EventsController, BookingsController],
  providers: [TicketingDatabase, EventsService, BookingsService, AdminGuard, AuthenticatedGuard, IdentityTokenVerifier],
})
export class AppModule {}
