import { CanActivate, ExecutionContext, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { IdentityTokenVerifier } from './identity-token.verifier';

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(@Inject(IdentityTokenVerifier) private readonly tokens: IdentityTokenVerifier) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { headers } = context.switchToHttp().getRequest<{ headers: { authorization?: string } }>();
    const identity = await this.tokens.verifyBearer(headers.authorization);
    if (identity.role !== 'admin') {
      throw new ForbiddenException('An admin account is required.');
    }
    return true;
  }
}
