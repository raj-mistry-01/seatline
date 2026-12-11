import { Injectable } from '@nestjs/common';
import { createTransport, Transporter } from 'nodemailer';

@Injectable()
export class InvitationMailer {
  private transport?: Transporter;

  async sendCode(email: string, code: string, lifetimeMinutes: number): Promise<void> {
    const from = process.env.IDENTITY_SMTP_FROM;
    if (!from) {
      throw new Error('Set IDENTITY_SMTP_FROM before sending invitations.');
    }

    const transport = this.transport ??= this.createSmtpTransport();
    await transport.sendMail({
      from,
      to: { name: '', address: email },
      subject: 'Your Seatline admin invitation',
      text: `Use this code to create your Seatline admin account: ${code}\n\nIt expires in ${lifetimeMinutes} minutes.`,
    });
  }

  private createSmtpTransport(): Transporter {
    const host = process.env.IDENTITY_SMTP_HOST;
    const port = Number(process.env.IDENTITY_SMTP_PORT ?? 587);
    const user = process.env.IDENTITY_SMTP_USER;
    const pass = process.env.IDENTITY_SMTP_PASSWORD;
    if (!host || !user || !pass || !Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error('Configure the Identity SMTP host, port, username, and password.');
    }

    return createTransport({
      host,
      port,
      secure: port === 465,
      requireTLS: port !== 465,
      auth: { user, pass },
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 10000,
      disableFileAccess: true,
      disableUrlAccess: true,
    });
  }
}
