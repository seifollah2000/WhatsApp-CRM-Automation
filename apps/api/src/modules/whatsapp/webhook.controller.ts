import { Body, Controller, Get, Headers, HttpCode, Post, Query, Req } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { Public } from '../../common/decorators/metadata.decorators';
import { WebhookService, type MetaWebhookPayload } from './webhook.service';

/**
 * Public Meta callbacks. The GET endpoint is verification, the POST endpoint is
 * signature-verified and writes to a durable ledger before acknowledgement.
 */
@ApiExcludeController()
@Controller('webhooks/whatsapp')
export class WhatsappWebhookController {
  constructor(private readonly webhooks: WebhookService) {}

  @Public()
  @Get()
  verify(
    @Query('hub.mode') mode: string | undefined,
    @Query('hub.verify_token') token: string | undefined,
    @Query('hub.challenge') challenge: string | undefined,
  ) {
    return this.webhooks.verifyChallenge(mode, token, challenge);
  }

  @Public()
  @Post()
  @HttpCode(200)
  receive(
    @Req() request: AuthenticatedRequest,
    @Headers('x-hub-signature-256') signature: string | undefined,
    @Body() body: MetaWebhookPayload,
  ) {
    return this.webhooks.receive(request.rawBody, signature, body);
  }
}
