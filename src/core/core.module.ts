import { Module, StandardSchemaValidationPipe } from '@nestjs/common';
import { APP_GUARD, APP_PIPE } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { MailModule } from './mail/mail.module';
import { AppThrottlerGuard } from './throttler/app-throttler.guard';
import { UploadsModule } from './uploads/uploads.module';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule, minutes } from '@nestjs/throttler';

@Module({
  imports: [
    EventEmitterModule.forRoot(),
    MailModule,
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot([{ ttl: minutes(1), limit: 60 }]),
    UploadsModule,
  ],
  providers: [
    { provide: APP_PIPE, useClass: StandardSchemaValidationPipe },
    { provide: APP_GUARD, useClass: AppThrottlerGuard },
  ],
  exports: [],
})
export class CoreModule {}
