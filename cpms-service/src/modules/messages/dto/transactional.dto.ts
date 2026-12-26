import {
  IsEmail,
  IsInt,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

/**
 * Identity mail sent on behalf of auth-service. One address per call, never a
 * list: these messages carry a single-use token and must never fan out.
 */
abstract class TokenEmailDto {
  @IsEmail()
  to: string;

  /** require_tld is off so http://localhost links work in development. */
  @IsUrl({ require_tld: false })
  @MaxLength(2000)
  link: string;

  /** Taken from the caller's own token TTL; capped at 30 days. */
  @IsInt()
  @Min(1)
  @Max(60 * 24 * 30)
  expires_in_minutes: number;
}

export class VerifyEmailDto extends TokenEmailDto {}

export class PasswordResetDto extends TokenEmailDto {}

export class InvitationDto extends TokenEmailDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  workspace: string;

  @IsString()
  @MinLength(1)
  @MaxLength(120)
  inviter: string;

  @IsString()
  @MinLength(1)
  @MaxLength(60)
  role: string;
}
