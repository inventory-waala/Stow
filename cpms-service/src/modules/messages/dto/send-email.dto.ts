import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsEmail,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  MinLength,
} from 'class-validator';

export class SendEmailDto {
  /** One address or several. Capped so a single call cannot fan out. */
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(50)
  @IsEmail({}, { each: true })
  to: string[];

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  subject: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title: string;

  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(2000, { each: true })
  paragraphs: string[];

  @IsOptional()
  @IsString()
  @MaxLength(60)
  cta?: string;

  /** require_tld is off so http://localhost links work in development. */
  @IsOptional()
  @IsUrl({ require_tld: false })
  @MaxLength(2000)
  link?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  footer?: string;

  @IsOptional()
  @IsEmail()
  reply_to?: string;
}
