import { randomBytes, scrypt } from 'node:crypto';
import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { IdentityDatabase } from '../identity.database';

type RegisteredUser = { id: string; email: string; role: 'attendee' };

const scryptOptions = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

@Injectable()
export class RegistrationService {
  constructor(@Inject(IdentityDatabase) private readonly database: IdentityDatabase) {}

  async register(email: string, password: string): Promise<RegisteredUser> {
    const salt = randomBytes(16);
    const hash = await new Promise<Buffer>((resolve, reject) => {
      scrypt(password, salt, 64, scryptOptions, (error, key) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(key);
      });
    });
    const { N, r, p } = scryptOptions;
    const passwordHash = `scrypt$${N}$${r}$${p}$${salt.toString('base64')}$${hash.toString('base64')}`;

    const result = await this.database.query<RegisteredUser>(
      `INSERT INTO users (email, password_hash, role)
       VALUES ($1, $2, 'attendee')
       ON CONFLICT ((lower(email))) DO NOTHING
       RETURNING id, email, role`,
      [email, passwordHash],
    );
    const [user] = result.rows;
    if (!user) {
      throw new ConflictException('An account with this email already exists.');
    }
    return user;
  }
}
