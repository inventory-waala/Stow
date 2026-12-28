import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { MailService } from '../../mail/mail.service';
import { InternalAuthGuard } from '../../common/internal-auth.guard';
import { SendEmailDto } from './dto/send-email.dto';
import {
  InvitationDto,
  PasswordResetDto,
  VerifyEmailDto,
} from './dto/transactional.dto';
import * as templates from '../../mail/transactional';

/**
 * Called by other services, never by the browser directly — the web app has no
 * business triggering mail to arbitrary addresses.
 *
 * Identity mail gets a named route each, rather than one route with a
 * `template` field, so every payload is validated against what its own copy
 * actually needs. `/email` stays for one-off business mail that has no
 * template yet.
 *
 * Only the email channel exists today. WhatsApp and SMS get sibling routes
 * (`/messages/whatsapp`) so each can validate what its provider requires.
 */
@Controller('messages')
@UseGuards(InternalAuthGuard)
export class MessagesController {
  constructor(private readonly mail: MailService) {}

  @Post('email')
  async sendEmail(@Body() dto: SendEmailDto) {
    return this.mail.sendEmail({
      to: dto.to,
      subject: dto.subject,
      title: dto.title,
      paragraphs: dto.paragraphs,
      cta: dto.cta,
      link: dto.link,
      footer: dto.footer,
      reply_to: dto.reply_to,
    });
  }

  @Post('verify-email')
  async verifyEmail(@Body() dto: VerifyEmailDto) {
    return this.mail.sendEmail(
      templates.verifyEmail(dto, this.mail.brandName),
    );
  }

  @Post('password-reset')
  async passwordReset(@Body() dto: PasswordResetDto) {
    return this.mail.sendEmail(
      templates.passwordReset(dto, this.mail.brandName),
    );
  }

  @Post('invitation')
  async invitation(@Body() dto: InvitationDto) {
    return this.mail.sendEmail(
      templates.invitation(dto, this.mail.brandName),
    );
  }
}
