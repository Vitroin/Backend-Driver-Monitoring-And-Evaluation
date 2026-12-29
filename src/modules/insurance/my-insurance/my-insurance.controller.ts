import { AllowedRoles, CurrentUser } from '@common';
import { UserRole } from '@common/enums';
import type { UserDocument } from '@modules/users/user.model';
import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { accidentSchema, type AccidentDto } from '../insurance.dto';
import { MyInsuranceService } from './my-insurance.service';

@ApiBearerAuth()
@ApiResponse({ status: 404, description: 'You have no insurance application' })
@AllowedRoles([UserRole.DRIVER])
@Controller('me')
export class MyInsuranceController {
  constructor(private readonly myInsuranceService: MyInsuranceService) {}

  @ApiOperation({ summary: 'My application or policy, my trips for it and my claims' })
  @Get('insurance')
  get(@CurrentUser() driver: UserDocument) {
    return this.myInsuranceService.get(driver);
  }

  @ApiOperation({ summary: 'Agree to drive the trips' })
  @HttpCode(200)
  @Post('insurance/accept')
  accept(@CurrentUser() driver: UserDocument) {
    return this.myInsuranceService.answer(driver, true);
  }

  @ApiOperation({ summary: 'Refuse; this is final' })
  @HttpCode(200)
  @Post('insurance/refuse')
  refuse(@CurrentUser() driver: UserDocument) {
    return this.myInsuranceService.answer(driver, false);
  }

  @ApiOperation({ summary: 'Start a trip the insurer will see' })
  @HttpCode(200)
  @Post('insurance/trips')
  startTrip(@CurrentUser() driver: UserDocument) {
    return this.myInsuranceService.startTrip(driver);
  }

  @ApiOperation({ summary: 'Report an accident' })
  @Post('claims')
  reportAccident(@CurrentUser() driver: UserDocument, @Body({ schema: accidentSchema }) dto: AccidentDto) {
    return this.myInsuranceService.reportAccident(driver, dto);
  }
}
