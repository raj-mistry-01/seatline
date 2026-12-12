import { createPrivateKey, createPublicKey, KeyObject } from 'node:crypto';
import { ForbiddenException, Inject, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

export type IdentityRole = 'attendee' | 'admin';

const lifetimeSeconds = 900;
const issuer = 'seatline-identity';
const audience = 'seatline-api';
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

@Injectable()
export class AccessTokenService {
  private signingKey?: KeyObject;
  private verificationKey?: string;

  constructor(@Inject(JwtService) private readonly jwt: JwtService) {}

  async issue(userId: string, role: IdentityRole) {
    const accessToken = await this.jwt.signAsync({ role }, {
      privateKey: this.signingKey ??= this.loadSigningKey(),
      algorithm: 'RS256',
      issuer,
      audience,
      subject: userId,
      expiresIn: lifetimeSeconds,
    });

    return { accessToken, tokenType: 'Bearer', expiresIn: lifetimeSeconds };
  }

  async attendeeId(authorization?: string) {
    const match = /^Bearer +([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(authorization ?? '');
    if (!match) throw new UnauthorizedException('A valid bearer access token is required.');
    const publicKey = this.verificationKey ??= createPublicKey(this.signingKey ??= this.loadSigningKey())
      .export({ format: 'pem', type: 'spki' }).toString();
    let claims: { sub?: string; role?: IdentityRole; exp?: number };
    try {
      claims = await this.jwt.verifyAsync(match[1], { publicKey, algorithms: ['RS256'], issuer, audience });
    } catch {
      throw new UnauthorizedException('Invalid or expired access token.');
    }
    if (!claims.sub || !uuid.test(claims.sub) || !Number.isSafeInteger(claims.exp)) {
      throw new UnauthorizedException('Invalid or expired access token.');
    }
    if (claims.role !== 'attendee') throw new ForbiddenException('An attendee account is required.');
    return claims.sub;
  }

  private loadSigningKey(): KeyObject {
    try {
      const encoded = process.env.IDENTITY_JWT_PRIVATE_KEY;
      const key = createPrivateKey({ key: Buffer.from(encoded ?? '', 'base64'), format: 'der', type: 'pkcs8' });
      if (key.asymmetricKeyType === 'rsa' && (key.asymmetricKeyDetails?.modulusLength ?? 0) >= 2048) {
        return key;
      }
    } catch {
      // Avoid including key material in errors.
    }
    throw new ServiceUnavailableException('Identity JWT signing is unavailable.');
  }
}
