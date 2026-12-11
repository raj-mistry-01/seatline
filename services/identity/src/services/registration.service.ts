import { createHash } from 'node:crypto';
import { BadRequestException, ConflictException, Inject, Injectable } from '@nestjs/common';
import { DatabaseError } from 'pg';
import { IdentityDatabase } from '../identity.database';
import { hashPassword } from '../security/password-hash';

type RegisteredUser = { id: string; email: string; role: 'attendee' | 'admin' };

const maximumInvitationAttempts = 5;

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

  async registerAdmin(email: string, password: string, code: string): Promise<RegisteredUser> {
    const codeHash = createHash('sha256').update(code).digest();
    const passwordHash = await hashPassword(password);

    try {
      const { rows: [user] } = await this.database.query<RegisteredUser>(
        `WITH checked_invitation AS (
           UPDATE admin_invitations
           SET used_at = CASE WHEN code_hash = $2 THEN CURRENT_TIMESTAMP ELSE NULL END,
               failed_attempts = failed_attempts + CASE WHEN code_hash = $2 THEN 0 ELSE 1 END
           WHERE lower(email) = $1
             AND used_at IS NULL
             AND expires_at > CURRENT_TIMESTAMP
             AND failed_attempts < $4
           RETURNING used_at
         )
         INSERT INTO users (email, password_hash, role)
         SELECT $1, $3, 'admin' FROM checked_invitation WHERE used_at IS NOT NULL
         RETURNING id, email, role`,
        [email, codeHash, passwordHash, maximumInvitationAttempts],
      );
      if (!user) {
        throw new BadRequestException('Invalid or expired admin invitation.');
      }
      return user;
    } catch (error) {
      if (error instanceof DatabaseError && error.code === '23505'
          && error.constraint === 'users_email_case_insensitive_idx') {
        throw new ConflictException('An account with this email already exists.');
      }
      throw error;
    }
  }
}
