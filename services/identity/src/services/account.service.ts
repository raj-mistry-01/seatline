import { ConflictException, ForbiddenException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { DatabaseError } from 'pg';
import { IdentityDatabase } from '../identity.database';
import { hashPassword, verifyPassword } from '../security/password-hash';

type AttendeeAccount = { id: string; email: string; role: 'attendee' };
type Changes = { email?: string; newPassword?: string; currentPassword: string };

@Injectable()
export class AccountService {
  constructor(@Inject(IdentityDatabase) private readonly database: IdentityDatabase) {}

  async get(userId: string): Promise<AttendeeAccount> {
    const { rows: [account] } = await this.database.query<AttendeeAccount>(
      "SELECT id, email, role FROM users WHERE id = $1 AND role = 'attendee'", [userId],
    );
    if (!account) throw new UnauthorizedException('Account is no longer available.');
    return account;
  }

  async update(userId: string, changes: Changes): Promise<AttendeeAccount> {
    const { rows: [current] } = await this.database.query<{ email: string; password_hash: string }>(
      "SELECT email, password_hash FROM users WHERE id = $1 AND role = 'attendee'", [userId],
    );
    if (!current) throw new UnauthorizedException('Account is no longer available.');
    if (!await verifyPassword(changes.currentPassword, current.password_hash)) {
      throw new ForbiddenException('Current password is incorrect.');
    }
    const passwordHash = changes.newPassword ? await hashPassword(changes.newPassword) : null;
    try {
      const { rows: [updated] } = await this.database.query<AttendeeAccount>(
        `UPDATE users SET email = COALESCE($2, email), password_hash = COALESCE($3, password_hash)
         WHERE id = $1 AND role = 'attendee' AND email = $4 AND password_hash = $5
         RETURNING id, email, role`,
        [userId, changes.email ?? null, passwordHash, current.email, current.password_hash],
      );
      if (!updated) throw new ConflictException('Your account changed in another request. Refresh and try again.');
      return updated;
    } catch (error) {
      if (error instanceof DatabaseError && error.code === '23505' && error.constraint === 'users_email_case_insensitive_idx') {
        throw new ConflictException('An account with this email already exists.');
      }
      throw error;
    }
  }
}
