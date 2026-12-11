import { BadRequestException, Body, Controller, Inject, Post } from '@nestjs/common';
import { RegistrationService } from './registration.service';

@Controller('api/auth')
export class RegistrationController {
  constructor(@Inject(RegistrationService) private readonly registration: RegistrationService) {}

  @Post('register')
  register(@Body() body: { email?: unknown; password?: unknown } | undefined) {
    if (typeof body?.email !== 'string' || typeof body?.password !== 'string') {
      throw new BadRequestException('Email and password are required.');
    }

    return this.registration.register(body.email.trim().toLowerCase(), body.password);
  }
}
