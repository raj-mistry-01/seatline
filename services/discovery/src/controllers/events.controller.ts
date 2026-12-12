import { Controller, Get, Headers, Inject, Query } from '@nestjs/common';
import { DiscoveryTokenVerifier } from '../auth/discovery-token.verifier';
import { parsePage, parseSearch } from '../services/listing-options';
import { ListingsService } from '../services/listings.service';

@Controller('api/events')
export class EventsController {
  constructor(
    @Inject(DiscoveryTokenVerifier) private readonly tokens: DiscoveryTokenVerifier,
    @Inject(ListingsService) private readonly listings: ListingsService,
  ) {}

  @Get()
  async list(@Headers('authorization') authorization: string | undefined, @Query() query: Record<string, unknown>) {
    await this.tokens.verifyBearer(authorization);
    return this.listings.list(parsePage(query));
  }

  @Get('search')
  async search(@Headers('authorization') authorization: string | undefined, @Query() query: Record<string, unknown>) {
    await this.tokens.verifyBearer(authorization);
    return this.listings.search(parseSearch(query));
  }
}
