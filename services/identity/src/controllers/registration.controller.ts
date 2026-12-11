import { BadRequestException, Body, Controller, Inject, Post } from '@nestjs/common';
import { RegistrationService } from '../services/registration.service';

const emailPattern = /^[^\s@\u0000]+@[^\s@\u0000]+\.[^\s@\u0000]+$/u;
const minimumPasswordLength = 15;
const maximumPasswordLength = 128;
type RegistrationBody = { email?: unknown; password?: unknown };

@Controller('api/auth')
export class RegistrationController {
  constructor(@Inject(RegistrationService) private readonly registration: RegistrationService) {}

  @Post('register')
  register(@Body() body: RegistrationBody | undefined) {
    const { email, password } = this.validateCredentials(body);
    return this.registration.register(email, password);
  }

  @Post('register/admin')
  registerAdmin(@Body() body: (RegistrationBody & { code?: unknown }) | undefined) {
    const { email, password } = this.validateCredentials(body);
    const code = typeof body?.code === 'string' ? body.code.trim() : '';
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(code)) {
      throw new BadRequestException('Enter a valid invitation code.');
    }

    return this.registration.registerAdmin(email, password, code);
  }

  private validateCredentials(body: RegistrationBody | undefined) {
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

    return { email, password: body.password };
  }
}
