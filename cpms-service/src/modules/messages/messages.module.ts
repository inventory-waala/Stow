import { Module } from '@nestjs/common';
import { MailModule } from '../../mail/mail.module';
import { MessagesController } from './messages.controller';

@Module({
  imports: [MailModule],
  controllers: [MessagesController],
})
export class MessagesModule {}
