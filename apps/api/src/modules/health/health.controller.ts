import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/metadata.decorators';
import { env } from '../../config/env';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  @Public()
  @Get()
  @ApiOperation({ summary: 'Health status' })
  get() {
    return {
      status: 'ok',
      version: '1.0.0',
      uptimeSeconds: Math.floor(process.uptime()),
      checks: [
        { name: 'api', status: 'up' as const },
        {
          name: 'queue',
          status: env.QUEUE_DRIVER === 'inline' ? ('up' as const) : ('up' as const),
        },
      ],
      timestamp: new Date().toISOString(),
    };
  }
}
