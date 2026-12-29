import { AllowedRoles, CurrentUser } from '@common';
import { UserRole } from '@common/enums';
import { useHandshakeToken } from '@common/helpers/handshake-token.helper';
import type { UserDocument } from '@modules/users/user.model';
import { ArgumentsHost, Catch, type ExceptionFilter, HttpException, Logger, UseFilters } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { MessageBody, OnGatewayInit, SubscribeMessage, WebSocketGateway } from '@nestjs/websockets';
import type { Namespace } from 'socket.io';
import {
  completeTelemetrySchema,
  telemetryBatchSchema,
  type CompleteTelemetryDto,
  type TelemetryBatchDto,
} from './dtos';
import { TelemetryService } from './telemetry.service';

/** Answers errors through the message's own acknowledgement, so the phone knows which batch failed and why. */
@Catch()
class AckExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('TelemetryGateway');

  catch(exception: unknown, host: ArgumentsHost) {
    const known = exception instanceof HttpException;
    if (!known) this.logger.error(exception);
    const acknowledge = host.getArgs().find((argument) => typeof argument === 'function');
    acknowledge?.({
      ok: false,
      status: known ? exception.getStatus() : 500,
      message: known ? exception.message : 'Internal server error',
    });
  }
}

/**
 * Socket.IO namespace /telemetry: the driver's phone sends what the car's unit or its own sensors recorded.
 * Every message is acknowledged with `{ ok: true, … }` or `{ ok: false, status, message }`. The global guards check
 * the token on every message, so a phone whose token expired gets a 401, refreshes it and connects again.
 *
 * Not throttled: the limit counts requests per IP, and a phone that was offline sends many batches at once.
 */
@SkipThrottle()
@UseFilters(new AckExceptionFilter())
@AllowedRoles([UserRole.DRIVER, UserRole.INDEPENDENT_DRIVER])
@WebSocketGateway({ namespace: 'telemetry' })
export class TelemetryGateway implements OnGatewayInit {
  constructor(private readonly telemetryService: TelemetryService) {}

  afterInit(namespace: Namespace) {
    useHandshakeToken(namespace);
  }

  @SubscribeMessage('telemetry:batch')
  async batch(
    @CurrentUser() driver: UserDocument,
    @MessageBody({ schema: telemetryBatchSchema }) dto: TelemetryBatchDto,
  ) {
    return { ok: true, ...(await this.telemetryService.saveBatch(driver, dto)) };
  }

  @SubscribeMessage('telemetry:complete')
  async complete(
    @CurrentUser() driver: UserDocument,
    @MessageBody({ schema: completeTelemetrySchema }) dto: CompleteTelemetryDto,
  ) {
    return { ok: true, ...(await this.telemetryService.complete(driver, dto)) };
  }
}
