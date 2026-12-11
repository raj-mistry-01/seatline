import { BadRequestException, Body, Controller, Inject, Post } from '@nestjs/common';
import { RegistrationService } from '../services/registration.service';

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
const minimumPasswordLength = 15;
const maximumPasswordLength = 128;

@Controller('api/auth')
export class RegistrationController {
  constructor(@Inject(RegistrationService) private readonly registration: RegistrationService) {}

  @Post('register')
  register(@Body() body: { email?: unknown; password?: unknown } | undefined) {
    if (typeof body?.email !== 'string' || typeof body?.password !== 'string') {
      throw new BadRequestException('Email and password are required.');
    }

    const email = body.email.trim().toLowerCase();
    if (email.length > 254 || !emailPattern.test(email)) {
      throw new BadRequestException('Enter a valid email address.');
    }

    const passwordLength = Array.from(body.password).length;
    if (passwordLength < minimumPasswordLength || passwordLength > maximumPasswordLength) {
      throw new BadRequestException(
        `Password must be between ${minimumPasswordLength} and ${maximumPasswordLength} characters.`,
      );
    }

    return this.registration.register(email, body.password);
  }
}
