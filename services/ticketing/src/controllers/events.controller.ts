import {
  BadRequestException, Body, Controller, Delete, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, UseGuards,
} from '@nestjs/common';
import { AdminGuard } from '../auth/admin.guard';
import { EventsService } from '../services/events.service';

const dateTimePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/u;
const maximumSeatCount = 2147483647;

function requiredText(value: unknown, field: string): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text || text.includes('\u0000')) {
    throw new BadRequestException(`${field} must be a non-empty string.`);
  }
  return text;
}

function nonnegativeInteger(value: unknown, field: string, maximum: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > maximum) {
    throw new BadRequestException(`${field} must be a non-negative integer up to ${maximum}.`);
  }
  return value;
}

function eventStart(value: unknown): string {
  if (typeof value === 'string' && dateTimePattern.test(value)) {
    const date = new Date(value);
    const calendarDate = value.slice(0, 10);
    const midnight = new Date(`${calendarDate}T00:00:00.000Z`);
    if (Number.isFinite(date.getTime()) && Number.isFinite(midnight.getTime())
        && midnight.toISOString().startsWith(calendarDate)) {
      return date.toISOString();
    }
  }
  throw new BadRequestException('startsAt must be a valid ISO 8601 timestamp with a time zone.');
}

function eventDetails(body: Record<string, unknown> | undefined) {
  return {
    code: requiredText(body?.code, 'code'),
    name: requiredText(body?.name, 'name'),
    venue: requiredText(body?.venue, 'venue'),
    category: requiredText(body?.category, 'category'),
    startsAt: eventStart(body?.startsAt),
    ticketPricePaise: nonnegativeInteger(body?.ticketPricePaise, 'ticketPricePaise', Number.MAX_SAFE_INTEGER),
  };
}

@Controller('api/events')
@UseGuards(AdminGuard)
export class EventsController {
  constructor(@Inject(EventsService) private readonly events: EventsService) {}

  @Post()
  create(@Body() body: Record<string, unknown> | undefined) {
    return this.events.create({
      ...eventDetails(body),
      availableSeats: nonnegativeInteger(body?.availableSeats, 'availableSeats', maximumSeatCount),
    });
  }

  @Put(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: Record<string, unknown> | undefined) {
    return this.events.update(id, eventDetails(body));
  }

  @Post(':id/add-seats')
  @HttpCode(200)
  addSeats(@Param('id', ParseUUIDPipe) id: string, @Body() body: Record<string, unknown> | undefined) {
    const seats = nonnegativeInteger(body?.seats, 'seats', maximumSeatCount);
    if (seats === 0) {
      throw new BadRequestException('seats must be greater than zero.');
    }
    return this.events.addSeats(id, seats);
  }

  @Delete(':id')
  @HttpCode(204)
  delete(@Param('id', ParseUUIDPipe) id: string) {
    return this.events.delete(id);
  }
}
