import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { DiscoveryTokenVerifier } from './auth/discovery-token.verifier';
import { EventsController } from './controllers/events.controller';
import { DiscoveryDatabase } from './discovery.database';
import { ListingsService } from './services/listings.service';

@Module({
  imports: [JwtModule.register({})],
  controllers: [EventsController],
  providers: [DiscoveryDatabase, DiscoveryTokenVerifier, ListingsService],
})
export class AppModule {}
