import { BadRequestException, Body, Controller, Inject, Post } from '@nestjs/common';
import { RegistrationService } from '../services/registration.service';
import { normalizeEmail, validateNewPassword } from '../security/account-input';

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

    return { email: normalizeEmail(body.email), password: validateNewPassword(body.password) };
  }
}
