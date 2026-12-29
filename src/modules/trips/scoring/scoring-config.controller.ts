import { AllowedRoles } from '@common';
import { UserRole } from '@common/enums';
import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { LOW_RISK_MIN_SCORE, MEDIUM_RISK_MIN_SCORE } from '../helpers/trip-scoring';
import * as scoring from './penalties';

/** The parameters penalties.ts uses. They are part of the code, so there is one version. */
export const SCORING_CONFIG = {
  _id: 'scoring-v1',
  version: 1,
  weights: scoring.RISK_WEIGHTS,
  frequency: { alpha: scoring.FREQUENCY_STEP, windowMin: scoring.FREQUENCY_WINDOW_MS / 60_000 },
  correlation: { multiplier: scoring.CORRELATION_FACTOR, windowSec: scoring.CORRELATION_WINDOW_MS / 1000 },
  duration: { cap: scoring.MAX_DURATION_FACTOR, unitSec: scoring.DURATION_UNIT_MS / 1000 },
  riskThresholds: { lowMin: LOW_RISK_MIN_SCORE, mediumMin: MEDIUM_RISK_MIN_SCORE },
  activeFrom: '2026-12-29T00:00:00.000Z',
  createdBy: { _id: 'sahi', name: 'Sahi' },
};

@ApiBearerAuth()
@AllowedRoles([UserRole.SUPER_ADMIN])
@Controller('config/scoring')
export class ScoringConfigController {
  @ApiOperation({ summary: 'The scoring parameters in use' })
  @Get()
  current() {
    return SCORING_CONFIG;
  }

  @ApiOperation({ summary: 'Every version of the scoring parameters, newest first' })
  @Get('versions')
  versions() {
    return [SCORING_CONFIG];
  }
}
