import { Body, Controller, Headers, HttpCode, Inject, Post, UnauthorizedException } from '@nestjs/common';
import { buildSchema, graphql } from 'graphql';
import { DiscoveryTokenVerifier } from '../auth/discovery-token.verifier';
import { parsePage, parseSearch } from '../services/listing-options';
import { ListingsService } from '../services/listings.service';

const schema = buildSchema(`
  type EventListing {
    id: ID!
    code: String!
    name: String!
    venue: String!
    category: String!
    startsAt: String!
    ticketPricePaise: Float!
    availableSeats: Int!
    listingVersion: Float!
  }

  type Query {
    events(limit: Int, offset: Int): [EventListing!]!
    searchEvents(
      name: String, venue: String, category: String,
      startsFrom: String, startsTo: String,
      minPricePaise: Float, maxPricePaise: Float,
      limit: Int, offset: Int
    ): [EventListing!]!
  }
`);

type GraphqlBody = { query?: unknown; variables?: unknown; operationName?: unknown };

function suppliedArguments(args: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(args).filter(([, value]) => value !== null));
}

@Controller('graphql')
export class DiscoveryGraphqlController {
  constructor(
    @Inject(DiscoveryTokenVerifier) private readonly tokens: DiscoveryTokenVerifier,
    @Inject(ListingsService) private readonly listings: ListingsService,
  ) {}

  @Post()
  @HttpCode(200)
  async execute(@Headers('authorization') authorization: string | undefined, @Body() body?: GraphqlBody) {
    try {
      await this.tokens.verifyBearer(authorization);
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        return { errors: [{ message: error.message, extensions: { code: 'UNAUTHENTICATED' } }] };
      }
      throw error;
    }
    if (typeof body?.query !== 'string' || !body.query.trim()) {
      return { errors: [{ message: 'Provide a GraphQL query.' }] };
    }

    const { variables, operationName } = body;
    if ((variables != null && (typeof variables !== 'object' || Array.isArray(variables)))
        || (operationName != null && typeof operationName !== 'string')) {
      return { errors: [{ message: 'GraphQL variables must be an object and operationName must be a string.' }] };
    }
    return graphql({
      schema,
      source: body.query,
      variableValues: variables as Record<string, unknown> | null | undefined,
      operationName,
      rootValue: {
        events: (args: Record<string, unknown>) => this.listings.list(parsePage(suppliedArguments(args))),
        searchEvents: (args: Record<string, unknown>) => this.listings.search(parseSearch(suppliedArguments(args))),
      },
    });
  }
}
