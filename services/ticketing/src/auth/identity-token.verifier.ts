import { createPublicKey } from 'node:crypto';
import { Inject, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu;

type IdentityClaims = {
  sub?: unknown;
  role?: unknown;
  exp?: unknown;
};

@Injectable()
export class IdentityTokenVerifier {
  private publicKey?: string;

  constructor(@Inject(JwtService) private readonly jwt: JwtService) {}

  verifyBearer(authorization?: string) {
    const match = /^Bearer +([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/iu.exec(authorization ?? '');
    if (!match) {
      throw new UnauthorizedException('A valid bearer access token is required.');
    }
    return this.verify(match[1]);
  }

  async verify(token: string) {
    const publicKey = this.publicKey ??= this.loadPublicKey();
    let claims: IdentityClaims;
    try {
      claims = await this.jwt.verifyAsync<IdentityClaims>(token, {
        publicKey,
        algorithms: ['RS256'],
        issuer: 'seatline-identity',
        audience: 'seatline-api',
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired access token.');
    }

    if (typeof claims?.sub !== 'string' || !uuidPattern.test(claims.sub)
        || (claims.role !== 'attendee' && claims.role !== 'admin')
        || !Number.isSafeInteger(claims.exp)) {
      throw new UnauthorizedException('Invalid or expired access token.');
    }

    return { userId: claims.sub, role: claims.role };
  }

  private loadPublicKey(): string {
    try {
      const encoded = process.env.TICKETING_JWT_PUBLIC_KEY ?? '';
      const key = createPublicKey({ key: Buffer.from(encoded, 'base64'), format: 'der', type: 'spki' });
      if (key.asymmetricKeyType === 'rsa' && (key.asymmetricKeyDetails?.modulusLength ?? 0) >= 2048) {
        return key.export({ format: 'pem', type: 'spki' }).toString();
      }
    } catch {
      // Report configuration errors without including key material.
    }
    throw new ServiceUnavailableException('Ticketing token verification is unavailable.');
  }
}
