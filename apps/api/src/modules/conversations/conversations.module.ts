import { Module } from '@nestjs/common';
import { WhatsappModule } from '../whatsapp/whatsapp.module';
import { ConversationsController } from './conversations.controller';
import { ConversationsService } from './conversations.service';
import { FilesController } from './files.controller';

@Module({
  imports: [WhatsappModule],
  controllers: [ConversationsController, FilesController],
  providers: [ConversationsService],
  exports: [ConversationsService],
})
export class ConversationsModule {}
