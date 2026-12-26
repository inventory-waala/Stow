import { Controller, Get } from '@nestjs/common';
import { MailService } from './mail/mail.service';

@Controller('health')
export class HealthController {
  constructor(private readonly mail: MailService) {}

  /**
   * Deliberately cheap: no SMTP round trip, so this stays usable as a liveness
   * probe. `mail_configured: false` means the service is up but in dry-run mode
   * — messages are logged instead of sent.
   */
  @Get()
  check() {
    return {
      status: 'ok',
      service: 'cpms-service',
      mail_configured: this.mail.isConfigured,
    };
  }
}
