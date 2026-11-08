import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/metadata.decorators';
import { env, corsOrigins } from '../../config/env';

@ApiTags('Public')
@Controller()
export class PublicController {
  @Public()
  @Get('public/config')
  @ApiOperation({ summary: 'Public configuration for the web app' })
  config() {
    return {
      appName: 'WhatsApp CRM & Automation',
      apiVersion: 'v1',
      features: {
        mockWhatsApp: env.WHATSAPP_PROVIDER === 'mock',
        queueDriver: env.QUEUE_DRIVER,
        devEndpoints: env.ALLOW_DEV_ENDPOINTS,
      },
      socketUrl: `ws://localhost:${env.PORT}`,
      socketCorsOrigins: corsOrigins,
    };
  }
}
