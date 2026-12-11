import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { IdentityDatabase } from '../identity.database';
import { verifyPassword } from '../security/password-hash';
import { AccessTokenService, IdentityRole } from './access-token.service';

type SignInAccount = { id: string; role: IdentityRole; password_hash: string };

@Injectable()
export class LoginService {
  constructor(
    @Inject(IdentityDatabase) private readonly database: IdentityDatabase,
    @Inject(AccessTokenService) private readonly tokens: AccessTokenService,
  ) {}

  async signIn(email: string, password: string) {
    const { rows: [account] } = await this.database.query<SignInAccount>(
      'SELECT id, role, password_hash FROM users WHERE lower(email) = $1',
      [email],
    );
    const matches = await verifyPassword(password, account?.password_hash);
    if (!account || !matches) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    return this.tokens.issue(account.id, account.role);
  }
}
