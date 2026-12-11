import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { IdentityDatabase } from '../identity.database';
import { InvitationMailer } from './invitation-mailer.service';

const invitationLifetimeMinutes = 15;

@Injectable()
export class AdminInvitationService {
  private readonly logger = new Logger(AdminInvitationService.name);

  constructor(
    @Inject(IdentityDatabase) private readonly database: IdentityDatabase,
    @Inject(InvitationMailer) private readonly mailer: InvitationMailer,
  ) {}

  async sendToApprovedEmail(email: string): Promise<void> {
    const code = randomBytes(24).toString('base64url');
    const codeHash = createHash('sha256').update(code).digest();

    const { rows: [invitation] } = await this.database.query<{ email: string }>(
      `UPDATE admin_invitations
       SET code_hash = $2,
           created_at = CURRENT_TIMESTAMP,
           expires_at = CURRENT_TIMESTAMP + make_interval(mins => $3),
           failed_attempts = 0
       WHERE lower(email) = $1
         AND used_at IS NULL
         AND created_at <= CURRENT_TIMESTAMP - INTERVAL '1 minute'
       RETURNING email`,
      [email, codeHash, invitationLifetimeMinutes],
    );
    if (!invitation) {
      return;
    }

    try {
      await this.mailer.sendCode(invitation.email, code, invitationLifetimeMinutes);
    } catch {
      this.logger.error('Could not send an admin invitation. Check the SMTP settings and provider.');
    }
  }
}
