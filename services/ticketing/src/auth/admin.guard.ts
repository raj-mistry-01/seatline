import { CanActivate, ExecutionContext, ForbiddenException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { IdentityTokenVerifier } from './identity-token.verifier';

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(@Inject(IdentityTokenVerifier) private readonly tokens: IdentityTokenVerifier) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { headers } = context.switchToHttp().getRequest<{ headers: { authorization?: string } }>();
    const match = /^Bearer +([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/iu.exec(
      headers.authorization ?? '',
    );
    if (!match) {
      throw new UnauthorizedException('A valid bearer access token is required.');
    }

    const identity = await this.tokens.verify(match[1]);
    if (identity.role !== 'admin') {
      throw new ForbiddenException('An admin account is required.');
    }
    return true;
  }
}
