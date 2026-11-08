import { Global, Injectable, Logger, Module } from '@nestjs/common';
import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../../config/env';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/**
 * Mail delivery abstraction. In development the "log" driver prints the message
 * and action link to the API log so flows can be exercised without SMTP.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter: Transporter | null = null;

  constructor() {
    if (env.MAIL_DRIVER === 'smtp') {
      if (!env.SMTP_HOST) {
        throw new Error('SMTP_HOST is required when MAIL_DRIVER=smtp');
      }
      this.transporter = nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_SECURE,
        auth:
          env.SMTP_USER && env.SMTP_PASSWORD
            ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD }
            : undefined,
      });
    }
  }

  async send(message: MailMessage): Promise<void> {
    if (!this.transporter) {
      this.logger.log(`[mail:log] to=${message.to} subject="${message.subject}"\n${message.text}`);
      return;
    }
    await this.transporter.sendMail({
      from: env.MAIL_FROM,
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
  }

  sendPasswordReset(to: string, name: string, token: string): Promise<void> {
    const url = `${env.APP_URL}/auth/reset-password?token=${encodeURIComponent(token)}`;
    return this.send({
      to,
      subject: `${env.APP_NAME}: reset your password`,
      text: `Hello ${name},\n\nReset your password using this link (valid for 60 minutes):\n${url}\n\nIf you did not request this, ignore this email.`,
      html: `<p>Hello ${escapeHtml(name)},</p><p>Reset your password using the link below (valid for 60 minutes).</p><p><a href="${url}">Reset password</a></p><p>If you did not request this, you can ignore this email.</p>`,
    });
  }

  sendEmailVerification(to: string, name: string, token: string): Promise<void> {
    const url = `${env.APP_URL}/auth/verify-email?token=${encodeURIComponent(token)}`;
    return this.send({
      to,
      subject: `${env.APP_NAME}: verify your email`,
      text: `Hello ${name},\n\nVerify your email address:\n${url}\n\nThis link expires in 24 hours.`,
      html: `<p>Hello ${escapeHtml(name)},</p><p><a href="${url}">Verify your email address</a></p><p>This link expires in 24 hours.</p>`,
    });
  }

  sendTeamInvitation(
    to: string,
    inviterName: string,
    tenantName: string,
    token: string,
  ): Promise<void> {
    const url = `${env.APP_URL}/auth/accept-invitation?token=${encodeURIComponent(token)}`;
    return this.send({
      to,
      subject: `${env.APP_NAME}: invitation to ${tenantName}`,
      text: `${inviterName} invited you to join ${tenantName} on ${env.APP_NAME}.\n\nAccept the invitation:\n${url}\n\nThis link expires in 7 days.`,
      html: `<p>${escapeHtml(inviterName)} invited you to join <strong>${escapeHtml(tenantName)}</strong> on ${escapeHtml(env.APP_NAME)}.</p><p><a href="${url}">Accept invitation</a></p><p>This link expires in 7 days.</p>`,
    });
  }

  sendCampaignCompleted(to: string, name: string, campaignName: string): Promise<void> {
    return this.send({
      to,
      subject: `${env.APP_NAME}: campaign completed`,
      text: `Hello ${name},\n\nCampaign "${campaignName}" has finished. Open the dashboard for per-recipient results.`,
    });
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

@Global()
@Module({
  providers: [MailService],
  exports: [MailService],
})
export class MailModule {}
