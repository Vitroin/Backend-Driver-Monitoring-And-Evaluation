import { Module, StandardSchemaValidationPipe } from '@nestjs/common';
import { APP_GUARD, APP_PIPE } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { MailModule } from './mail/mail.module';
import { AppJwtModule } from '@modules/auth/token/jwt';
import { AppThrottlerGuard, THROTTLE_LIMITS } from './throttler/app-throttler.guard';
import { UploadsModule } from './uploads/uploads.module';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';

@Module({
  imports: [
    EventEmitterModule.forRoot(),
    MailModule,
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot(THROTTLE_LIMITS),
    AppJwtModule, // AppThrottlerGuard reads the user from the token
    UploadsModule,
  ],
  providers: [
    { provide: APP_PIPE, useClass: StandardSchemaValidationPipe },
    { provide: APP_GUARD, useClass: AppThrottlerGuard },
  ],
  exports: [],
})
export class CoreModule {}
