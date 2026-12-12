import {
  BadRequestException, Body, Controller, ForbiddenException, Get, Header, Headers, HttpCode, Inject,
  Param, ParseUUIDPipe, Post, Req, UseGuards,
} from '@nestjs/common';
import { AuthenticatedGuard, AuthenticatedRequest } from '../auth/authenticated.guard';
import { BookingsService } from '../services/bookings.service';

function attendeeId(request: AuthenticatedRequest): string {
  if (request.identity.role !== 'attendee') {
    throw new ForbiddenException('An attendee account is required.');
  }
  return request.identity.userId;
}

@Controller('api')
@UseGuards(AuthenticatedGuard)
export class BookingsController {
  constructor(@Inject(BookingsService) private readonly bookings: BookingsService) {}

  @Post('events/:id/book')
  book(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('idempotency-key') key: string | undefined,
    @Body() body: { tickets?: unknown } | undefined,
  ) {
    const userId = attendeeId(request);
    if (!key || !/^[\x21-\x2b\x2d-\x7e]{1,255}$/u.test(key)) {
      throw new BadRequestException('Provide a single Idempotency-Key header of 1 to 255 characters.');
    }
    const tickets = body?.tickets;
    if (typeof tickets !== 'number' || !Number.isInteger(tickets) || tickets < 1 || tickets > 2147483647) {
      throw new BadRequestException('tickets must be a positive integer up to 2147483647.');
    }
    return this.bookings.book(userId, id.toLowerCase(), tickets, key);
  }

  @Get('bookings/me')
  myBookings(@Req() request: AuthenticatedRequest) {
    return this.bookings.listFor(request.identity.userId);
  }

  @Get('bookings/me/notifications')
  @Header('Cache-Control', 'no-store')
  cancellationNotices(@Req() request: AuthenticatedRequest) {
    return this.bookings.listCancellationNotices(attendeeId(request));
  }

  @Post('bookings/:id/cancel')
  @HttpCode(200)
  cancel(@Req() request: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.bookings.cancel(attendeeId(request), id);
  }
}
