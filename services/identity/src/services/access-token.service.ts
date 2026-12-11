import { createPrivateKey, KeyObject } from 'node:crypto';
import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

export type IdentityRole = 'attendee' | 'admin';

const lifetimeSeconds = 900;

@Injectable()
export class AccessTokenService {
  private signingKey?: KeyObject;

  constructor(@Inject(JwtService) private readonly jwt: JwtService) {}

  async issue(userId: string, role: IdentityRole) {
    const accessToken = await this.jwt.signAsync({ role }, {
      privateKey: this.signingKey ??= this.loadSigningKey(),
      algorithm: 'RS256',
      issuer: 'seatline-identity',
      audience: 'seatline-api',
      subject: userId,
      expiresIn: lifetimeSeconds,
    });

    return { accessToken, tokenType: 'Bearer', expiresIn: lifetimeSeconds };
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
