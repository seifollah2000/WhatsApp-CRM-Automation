import { Global, Module } from '@nestjs/common';
import { TokenService } from './token.service';
import { EncryptionService } from '../crypto/encryption.service';

const TOKEN_SERVICE_OPTIONS_TOKEN = 'TOKEN_SERVICE_OPTIONS';

const DEFAULT_TOKEN_SERVICE_OPTIONS = {
  accessSecret: process.env.JWT_ACCESS_SECRET || 'local-access-secret',
  accessTTL: 900,
  refreshSecret: process.env.JWT_REFRESH_SECRET || 'local-refresh-secret',
  refreshTTL: 1800,
  encryptionKey: process.env.ENCRYPTION_KEY || 'local-encryption-key',
};

@Global()
@Module({
  imports: [],
  providers: [
    EncryptionService,
    {
      provide: TokenService,
      useFactory: () => {
        const service = new TokenService();
        service.configure(DEFAULT_TOKEN_SERVICE_OPTIONS);
        return service;
      },
    },
    {
      provide: TOKEN_SERVICE_OPTIONS_TOKEN,
      useValue: DEFAULT_TOKEN_SERVICE_OPTIONS,
    },
  ],
  exports: [TokenService, EncryptionService, TOKEN_SERVICE_OPTIONS_TOKEN],
})
export class TokensModule {}
