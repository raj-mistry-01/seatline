import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { DiscoveryTokenVerifier } from './auth/discovery-token.verifier';
import { EventsController } from './controllers/events.controller';
import { DiscoveryDatabase } from './discovery.database';
import { DiscoveryGraphqlController } from './graphql/discovery-graphql.controller';
import { ListingCache } from './services/listing-cache';
import { ListingsService } from './services/listings.service';

@Module({
  imports: [JwtModule.register({})],
  controllers: [EventsController, DiscoveryGraphqlController],
  providers: [DiscoveryDatabase, DiscoveryTokenVerifier, ListingCache, ListingsService],
})
export class AppModule {}
