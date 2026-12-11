import { BadRequestException, Body, Controller, Header, HttpCode, Inject, Post } from '@nestjs/common';
import { LoginService } from '../services/login.service';

@Controller('api/auth')
export class LoginController {
  constructor(@Inject(LoginService) private readonly login: LoginService) {}

  @Post('login')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  signIn(@Body() body: { email?: unknown; password?: unknown } | undefined) {
    if (typeof body?.email !== 'string' || typeof body?.password !== 'string') {
      throw new BadRequestException('Email and password are required.');
    }

    const email = body.email.trim().toLowerCase();
    const invalidEmail = !email || email.length > 254 || email.includes('\u0000');
    const invalidPassword = !body.password || Array.from(body.password).length > 128;
    if (invalidEmail || invalidPassword) {
      throw new BadRequestException('Enter a valid email and password.');
    }

    return this.login.signIn(email, body.password);
  }
}
