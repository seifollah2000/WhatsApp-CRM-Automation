import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module';
import { AuditModule } from '../audit/audit.module';
import { ContactsController } from './contacts.controller';
import { TagsModule } from './tags.module';
import { ContactsService } from './contacts.service';
import { ContactImportService } from './contact-import.service';
import { TagsService } from './tags.service';

@Module({
  imports: [SettingsModule, AuditModule, TagsModule],
  controllers: [ContactsController],
  providers: [ContactsService, ContactImportService, TagsService],
  exports: [ContactsService, TagsService],
})
export class ContactsModule {}
