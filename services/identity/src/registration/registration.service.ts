import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { IdentityDatabase } from '../identity.database';
import { hashPassword } from '../security/password-hash';

type RegisteredUser = { id: string; email: string; role: 'attendee' };

@Injectable()
export class RegistrationService {
  constructor(@Inject(IdentityDatabase) private readonly database: IdentityDatabase) {}

  async register(email: string, password: string): Promise<RegisteredUser> {
    const passwordHash = await hashPassword(password);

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
