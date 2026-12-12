import { CanActivate, ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { IdentityTokenVerifier } from './identity-token.verifier';

export type AuthenticatedRequest = {
  headers: { authorization?: string };
  identity: Awaited<ReturnType<IdentityTokenVerifier['verifyBearer']>>;
};

@Injectable()
export class AuthenticatedGuard implements CanActivate {
  constructor(@Inject(IdentityTokenVerifier) private readonly tokens: IdentityTokenVerifier) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    request.identity = await this.tokens.verifyBearer(request.headers.authorization);
    return true;
  }
}
