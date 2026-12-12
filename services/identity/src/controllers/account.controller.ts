import { BadRequestException, Body, Controller, Get, Header, Headers, Inject, Patch } from '@nestjs/common';
import { normalizeEmail, validateNewPassword, validPasswordInput } from '../security/account-input';
import { AccessTokenService } from '../services/access-token.service';
import { AccountService } from '../services/account.service';

type UpdateAccount = { email?: unknown; newPassword?: unknown; currentPassword?: unknown };

@Controller('api/auth/me')
export class AccountController {
  constructor(
    @Inject(AccountService) private readonly account: AccountService,
    @Inject(AccessTokenService) private readonly tokens: AccessTokenService,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  async get(@Headers('authorization') authorization?: string) {
    return this.account.get(await this.tokens.attendeeId(authorization));
  }

  @Patch()
  @Header('Cache-Control', 'no-store')
  async update(@Headers('authorization') authorization: string | undefined, @Body() body?: UpdateAccount) {
    const userId = await this.tokens.attendeeId(authorization);
    if (!validPasswordInput(body?.currentPassword)) throw new BadRequestException('Enter your current password.');
    const email = body.email === undefined ? undefined : normalizeEmail(body.email);
    const newPassword = body.newPassword === undefined ? undefined : validateNewPassword(body.newPassword);
    if (email === undefined && newPassword === undefined) throw new BadRequestException('Enter an email or a new password.');
    return this.account.update(userId, { currentPassword: body.currentPassword, email, newPassword });
  }
}
