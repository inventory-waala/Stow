/**
 * Lifetimes of the single-use tokens this service mints.
 *
 * These live in a module of their own because three places need them and two
 * of those already import each other: tokens.service and team.service create
 * the tokens, and mail.service passes the lifetime to cpms-service so the
 * email can say when the link stops working. Importing the constants from
 * either service would close an import cycle through MailService.
 *
 * Changing a value here changes both the real expiry and what the email says.
 */
export const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;
export const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;
export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export const toMinutes = (ms: number): number => Math.round(ms / 60000);
