import { BadRequestException, Body, Controller, HttpCode, Inject, Post } from '@nestjs/common';
import { AdminInvitationService } from '../services/admin-invitation.service';

const emailPattern = /^[^\s@<>,;\u0000]+@[^\s@<>,;\u0000]+\.[^\s@<>,;\u0000]+$/u;

@Controller('api/auth/admin-invitations')
export class AdminInvitationController {
  constructor(@Inject(AdminInvitationService) private readonly invitations: AdminInvitationService) {}

  @Post()
  @HttpCode(202)
  async requestInvitation(@Body() body: { email?: unknown } | undefined) {
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (email.length > 254 || !emailPattern.test(email)) {
      throw new BadRequestException('Enter a valid email address.');
    }

    await this.invitations.sendToApprovedEmail(email);
    return { message: 'If this address is eligible, Seatline will email an invitation code.' };
  }
}
