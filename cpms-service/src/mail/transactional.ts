import type { OutboundEmail } from './mail.service';

/**
 * Copy for identity mail. The templates live here rather than in auth-service
 * so all outbound wording sits in one place; auth-service supplies only the
 * facts it owns — the link it minted and how long that link lasts.
 */

/** "an admin", "a manager" — role names are written by whoever made them. */
function withArticle(role: string): string {
  return `${/^[aeiou]/i.test(role) ? 'an' : 'a'} ${role}`;
}

/**
 * Renders a token lifetime as English. auth-service sends the number of
 * minutes straight from its token service, so this wording cannot drift from
 * the real expiry the way a hardcoded "24 hours" would.
 *
 * Hours are preferred up to two days, because "24 hours" reads better than
 * "1 day" for a link someone is about to click.
 */
export function formatDuration(minutes: number): string {
  if (minutes < 60) {
    return `${minutes} minute${minutes === 1 ? '' : 's'}`;
  }
  if (minutes % 60 === 0 && minutes <= 48 * 60) {
    const hours = minutes / 60;
    return `${hours} hour${hours === 1 ? '' : 's'}`;
  }
  if (minutes % (60 * 24) === 0) {
    const days = minutes / (60 * 24);
    return `${days} day${days === 1 ? '' : 's'}`;
  }
  const hours = Math.round(minutes / 60);
  return `${hours} hour${hours === 1 ? '' : 's'}`;
}

export interface VerifyEmailData {
  to: string;
  link: string;
  expires_in_minutes: number;
}

export interface PasswordResetData {
  to: string;
  link: string;
  expires_in_minutes: number;
}

export interface InvitationData {
  to: string;
  link: string;
  expires_in_minutes: number;
  workspace: string;
  inviter: string;
  role: string;
}

export function verifyEmail(d: VerifyEmailData, brand: string): OutboundEmail {
  return {
    to: d.to,
    subject: `Verify your ${brand} email`,
    title: 'Verify your email address',
    paragraphs: [
      `Thanks for signing up for ${brand}. Confirm your email address to activate your account.`,
    ],
    cta: 'Verify email',
    link: d.link,
    footer: `This link expires in ${formatDuration(d.expires_in_minutes)}. If you did not create an account, you can ignore this email.`,
  };
}

export function passwordReset(
  d: PasswordResetData,
  brand: string,
): OutboundEmail {
  return {
    to: d.to,
    subject: `Reset your ${brand} password`,
    title: 'Reset your password',
    paragraphs: [
      'We received a request to reset the password for your account. Choose a new one using the button below.',
    ],
    cta: 'Reset password',
    link: d.link,
    footer: `This link expires in ${formatDuration(d.expires_in_minutes)}. If you did not request a reset, no action is needed.`,
  };
}

export function invitation(d: InvitationData, brand: string): OutboundEmail {
  return {
    to: d.to,
    subject: `${d.inviter} invited you to ${d.workspace}`,
    title: `Join ${d.workspace}`,
    paragraphs: [
      `${d.inviter} has invited you to ${d.workspace} on ${brand} as ${withArticle(d.role)}. Accept below to get access.`,
    ],
    cta: 'Accept invitation',
    link: d.link,
    footer: `This invitation expires in ${formatDuration(d.expires_in_minutes)}. If you were not expecting it, you can ignore this email.`,
  };
}
