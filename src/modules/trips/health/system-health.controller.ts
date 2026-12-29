import { AllowedRoles } from '@common';
import { UserRole } from '@common/enums';
import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { SystemHealthService, type SystemHealthDto } from './system-health.service';

@ApiBearerAuth()
@AllowedRoles([UserRole.SUPER_ADMIN])
@Controller('health')
export class SystemHealthController {
  constructor(private readonly systemHealthService: SystemHealthService) {}

  @ApiOperation({ summary: 'MongoDB, Redis and the AI service, and trips whose processing failed' })
  @Get('system')
  check(): Promise<SystemHealthDto> {
    return this.systemHealthService.check();
  }
}
