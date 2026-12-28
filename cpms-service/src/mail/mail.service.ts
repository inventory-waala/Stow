import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import type SMTPTransport from 'nodemailer/lib/smtp-transport';
import { renderEmail, renderText, EmailTemplate } from './mail.templates';

export interface SendResult {
  /** false when the service is unconfigured and the mail was only logged. */
  sent: boolean;
  dry_run: boolean;
  message_id: string | null;
}

export interface OutboundEmail {
  to: string | string[];
  subject: string;
  title: string;
  paragraphs: string[];
  cta?: string;
  link?: string;
  footer?: string;
  reply_to?: string;
}

/** How the service authenticates to the SMTP server. */
export type MailAuthMode = 'oauth2' | 'password' | 'none';

/**
 * Outbound email. Business messages (order confirmations, purchase orders to
 * suppliers) and identity mail composed from ./transactional on behalf of
 * auth-service.
 *
 * Authentication picks itself: OAuth2 when the client credentials are present,
 * otherwise a password, otherwise dry-run. Config:
 *
 *   MAIL_SERVICE   nodemailer "well-known service" (e.g. gmail). Optional.
 *   MAIL_HOST / MAIL_PORT / MAIL_SECURE   explicit SMTP; used when MAIL_SERVICE is unset.
 *   MAIL_USER                             the mailbox being sent from.
 *   MAIL_FROM                             From header; defaults to MAIL_USER.
 *
 *   OAuth2:   MAIL_CLIENT_ID / MAIL_CLIENT_SECRET / MAIL_REFRESH_TOKEN
 *             Obtain the refresh token with `npm run mail:token`.
 *   Password: MAIL_PASSWORD  (Gmail: an App Password, not the account password)
 *
 * With neither credential set the service runs in dry-run mode, so local
 * development needs nothing — the message is printed to the log.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter | null;
  private readonly from: string;
  private readonly brand: string;
  readonly authMode: MailAuthMode;

  constructor(private readonly config: ConfigService) {
    const user = config.get<string>('MAIL_USER');
    this.from = config.get<string>('MAIL_FROM') ?? user ?? 'no-reply@localhost';
    this.brand = config.get<string>('MAIL_BRAND') ?? 'Stow';

    const auth = this.buildAuth(user);
    this.authMode = auth.mode;

    if (!auth.options) {
      this.transporter = null;
      this.logger.warn(auth.reason);
      return;
    }

    const service = config.get<string>('MAIL_SERVICE');
    const options: SMTPTransport.Options = service
      ? { service, auth: auth.options }
      : {
          host: config.get<string>('MAIL_HOST'),
          port: Number(config.get<string>('MAIL_PORT') ?? 587),
          secure: config.get<string>('MAIL_SECURE') === 'true',
          auth: auth.options,
        };
    this.transporter = nodemailer.createTransport(options);

    this.logger.log(`Mail transport ready — ${auth.mode} auth as ${user}.`);
  }

  /**
   * Chooses the credential set. OAuth2 wins when its variables are present.
   *
   * A half-filled OAuth2 block does NOT silently fall back to the password:
   * that would send mail by a method the operator did not choose, and hide the
   * typo that caused it. It refuses and names the missing variable instead.
   */
  private buildAuth(user?: string): {
    mode: MailAuthMode;
    options: SMTPTransport.Options['auth'] | null;
    reason: string;
  } {
    if (!user) {
      return {
        mode: 'none',
        options: null,
        reason: 'MAIL_USER is not set — email will be logged, not sent.',
      };
    }

    const oauth = {
      MAIL_CLIENT_ID: this.config.get<string>('MAIL_CLIENT_ID'),
      MAIL_CLIENT_SECRET: this.config.get<string>('MAIL_CLIENT_SECRET'),
      MAIL_REFRESH_TOKEN: this.config.get<string>('MAIL_REFRESH_TOKEN'),
    };
    const present = Object.entries(oauth).filter(([, v]) => Boolean(v));

    if (present.length > 0) {
      const missing = Object.entries(oauth)
        .filter(([, v]) => !v)
        .map(([k]) => k);
      if (missing.length > 0) {
        return {
          mode: 'none',
          options: null,
          reason: `OAuth2 is partly configured — missing ${missing.join(', ')}. Email will be logged, not sent.`,
        };
      }
      return {
        mode: 'oauth2',
        options: {
          type: 'OAuth2' as const,
          user,
          clientId: oauth.MAIL_CLIENT_ID,
          clientSecret: oauth.MAIL_CLIENT_SECRET,
          refreshToken: oauth.MAIL_REFRESH_TOKEN,
          // No accessToken: nodemailer mints one from the refresh token on the
          // first send and caches it until it expires.
        },
        reason: '',
      };
    }

    const pass = this.config.get<string>('MAIL_PASSWORD');
    if (pass) {
      return { mode: 'password', options: { user, pass }, reason: '' };
    }

    return {
      mode: 'none',
      options: null,
      reason:
        'No credentials set (MAIL_PASSWORD, or MAIL_CLIENT_ID/SECRET/REFRESH_TOKEN) — email will be logged, not sent.',
    };
  }

  /** Brand name used in templates; set with MAIL_BRAND. */
  get brandName(): string {
    return this.brand;
  }

  get isConfigured(): boolean {
    return this.transporter !== null;
  }

  /**
   * Opens an SMTP connection and authenticates, without sending anything.
   * Not wired to /health, which stays cheap enough for a liveness probe —
   * this is the check worth running after changing credentials.
   */
  async verify(): Promise<boolean> {
    if (!this.transporter) return false;
    try {
      await this.transporter.verify();
      return true;
    } catch (err: any) {
      this.logger.error(`SMTP verify failed: ${err?.message ?? err}`);
      return false;
    }
  }

  /**
   * Unlike auth-service's mailer this one does NOT swallow failures. There the
   * send is a side effect of registering and must never fail the request; here
   * sending IS the request, so a caller that gets 2xx must be able to trust it.
   */
  async sendEmail(msg: OutboundEmail): Promise<SendResult> {
    const template: EmailTemplate = {
      brand: this.brand,
      title: msg.title,
      paragraphs: msg.paragraphs,
      cta: msg.cta,
      link: msg.link,
      footer: msg.footer,
    };
    const to = Array.isArray(msg.to) ? msg.to.join(', ') : msg.to;

    if (!this.transporter) {
      this.logger.log(
        `[mail:dry-run] to=${to} subject="${msg.subject}"\n${renderText(template)}`,
      );
      return { sent: false, dry_run: true, message_id: null };
    }

    try {
      const info = await this.transporter.sendMail({
        from: this.from,
        to,
        replyTo: msg.reply_to,
        subject: msg.subject,
        text: renderText(template),
        html: renderEmail(template),
      });
      this.logger.log(`Sent "${msg.subject}" to ${to}`);
      return {
        sent: true,
        dry_run: false,
        message_id: info.messageId ?? null,
      };
    } catch (err: any) {
      this.logger.error(
        `Failed to send "${msg.subject}" to ${to}: ${err?.message ?? err}`,
      );
      throw new ServiceUnavailableException('Email could not be sent');
    }
  }
}
