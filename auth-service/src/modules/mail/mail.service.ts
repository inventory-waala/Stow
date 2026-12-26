import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  EMAIL_VERIFICATION_TTL_MS,
  INVITE_TTL_MS,
  PASSWORD_RESET_TTL_MS,
  toMinutes,
} from '../../shared/token-ttl';

/**
 * Identity mail, sent through cpms-service.
 *
 * This service no longer talks to SMTP. It mints the token, builds the link
 * and hands both to cpms-service, which owns the wording and the transport.
 * The method names and signatures are unchanged from the nodemailer version,
 * so the three callers (users, auth, team) did not have to move.
 *
 * Nothing here throws. All three callers invoke these with `void` — a rejected
 * promise would be an unhandled rejection, which terminates the process on
 * current Node. More to the point, a mail outage must never fail registration
 * or a password reset: the token is already in the database, so a user whose
 * email did not arrive can ask for another one.
 *
 * Config:
 *   CPMS_SERVICE_URL   defaults to http://localhost:3005
 *   INTERNAL_API_KEY   shared secret; must match cpms-service's
 *   CPMS_TIMEOUT_MS    defaults to 5000
 *   APP_URL            web origin used to build links
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly timeoutMs: number;
  private readonly appUrl: string;

  constructor(private readonly config: ConfigService) {
    this.baseUrl = (
      config.get<string>('CPMS_SERVICE_URL') ?? 'http://localhost:3005'
    ).replace(/\/+$/, '');
    this.apiKey = config.get<string>('INTERNAL_API_KEY') ?? '';
    this.timeoutMs = Number(config.get<string>('CPMS_TIMEOUT_MS')) || 5000;
    this.appUrl = (
      config.get<string>('APP_URL') ?? 'http://localhost:3000'
    ).replace(/\/+$/, '');

    if (!this.apiKey) {
      this.logger.warn(
        'INTERNAL_API_KEY not set — cpms-service will reject every send. Email will be logged instead.',
      );
    }
  }

  /** True when this service has what it needs to reach cpms-service. */
  get isConfigured(): boolean {
    return this.apiKey !== '';
  }

  async sendVerificationEmail(to: string, token: string): Promise<void> {
    const link = `${this.appUrl}/verify-email?token=${encodeURIComponent(token)}`;
    await this.post('verify-email', {
      to,
      link,
      expires_in_minutes: toMinutes(EMAIL_VERIFICATION_TTL_MS),
    });
  }

  async sendPasswordResetEmail(to: string, token: string): Promise<void> {
    const link = `${this.appUrl}/reset-password?token=${encodeURIComponent(token)}`;
    await this.post('password-reset', {
      to,
      link,
      expires_in_minutes: toMinutes(PASSWORD_RESET_TTL_MS),
    });
  }

  async sendInviteEmail(
    to: string,
    token: string,
    context: { workspace: string; inviter: string; role: string },
  ): Promise<void> {
    const link = `${this.appUrl}/invite?token=${encodeURIComponent(token)}`;
    await this.post('invitation', {
      to,
      link,
      expires_in_minutes: toMinutes(INVITE_TTL_MS),
      ...context,
    });
  }

  /**
   * Never throws. On any failure the link is written to this service's log,
   * which is what the old dry-run mode did — local development stays workable
   * with cpms-service stopped.
   */
  private async post(
    route: string,
    body: Record<string, unknown>,
  ): Promise<void> {
    const url = `${this.baseUrl}/messages/${route}`;

    if (!this.apiKey) {
      this.logger.log(`[mail:no-key] ${route} to=${body.to}\n  ${body.link}`);
      return;
    }

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-internal-key': this.apiKey,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      });

      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        this.logger.error(
          `cpms-service rejected ${route} for ${body.to}: ${res.status} ${detail.slice(0, 300)}`,
        );
        this.logger.log(`[mail:undelivered] ${route}\n  ${body.link}`);
        return;
      }

      const result: any = await res.json().catch(() => ({}));
      if (result?.dry_run) {
        // cpms has no SMTP credentials; it logged the message on its side.
        this.logger.log(`[mail:dry-run via cpms] ${route} to=${body.to}`);
      } else {
        this.logger.log(`Sent ${route} to ${body.to}`);
      }
    } catch (err: any) {
      const reason =
        err?.name === 'TimeoutError'
          ? `no response in ${this.timeoutMs}ms`
          : (err?.message ?? String(err));
      this.logger.error(`cpms-service unreachable at ${url}: ${reason}`);
      this.logger.log(`[mail:undelivered] ${route}\n  ${body.link}`);
    }
  }
}
