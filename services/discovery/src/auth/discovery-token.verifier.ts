import { createPublicKey } from 'node:crypto';
import { Inject, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

type IdentityClaims = { sub?: unknown; role?: unknown; exp?: unknown };
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

@Injectable()
export class DiscoveryTokenVerifier {
  private publicKey?: string;

  constructor(@Inject(JwtService) private readonly jwt: JwtService) {}

  async verifyBearer(authorization?: string): Promise<void> {
    const match = /^Bearer +([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(authorization ?? '');
    if (!match) throw new UnauthorizedException('A valid bearer access token is required.');

    const publicKey = this.publicKey ??= this.loadPublicKey();
    try {
      const claims = await this.jwt.verifyAsync<IdentityClaims>(match[1], {
        publicKey, algorithms: ['RS256'], issuer: 'seatline-identity', audience: 'seatline-api',
      });
      if (typeof claims?.sub === 'string' && uuid.test(claims.sub) && Number.isSafeInteger(claims.exp)
          && (claims.role === 'attendee' || claims.role === 'admin')) return;
    } catch {
      throw new UnauthorizedException('Invalid or expired access token.');
    }
    throw new UnauthorizedException('Invalid or expired access token.');
  }

  private loadPublicKey(): string {
    try {
      const key = createPublicKey({
        key: Buffer.from(process.env.DISCOVERY_JWT_PUBLIC_KEY ?? '', 'base64'), format: 'der', type: 'spki',
      });
      if (key.asymmetricKeyType === 'rsa' && (key.asymmetricKeyDetails?.modulusLength ?? 0) >= 2048) {
        return key.export({ format: 'pem', type: 'spki' }).toString();
      }
    } catch {
      // Keep the key material out of configuration errors.
    }
    throw new ServiceUnavailableException('Discovery token verification is unavailable.');
  }
}
