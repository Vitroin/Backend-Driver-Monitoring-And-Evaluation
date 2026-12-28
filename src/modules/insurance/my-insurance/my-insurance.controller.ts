import { AllowedRoles, BaseResponseSchema, CurrentUser } from '@common';
import { UserRole } from '@common/enums';
import type { UserDocument } from '@modules/users/user.model';
import { Body, Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { offerSchema, type OfferDto } from '../clients/dtos';
import { insuranceTripSchema } from '../progress/insurance-trip.response';
import { acceptTermsSchema, type AcceptTermsDto } from './accept-terms.dto';
import { myInsuranceSchema } from './my-insurance.response';
import { MyInsuranceService } from './my-insurance.service';

// The logged-in driver's own insurance application. The insurer's side is ClientsController.
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Not logged in' })
@ApiResponse({ status: 404, description: 'I have no insurance application' })
@AllowedRoles([UserRole.DRIVER])
@Controller('me/insurance')
export class MyInsuranceController {
  constructor(private readonly myInsuranceService: MyInsuranceService) {}

  @ApiOperation({ summary: 'My application: the insurer, what it asks for, and the status' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(myInsuranceSchema) })
  @Get()
  get(@CurrentUser() driver: UserDocument) {
    return this.myInsuranceService.get(driver);
  }

  @ApiOperation({
    summary: 'Accept the terms',
    description:
      'Send the requiredTrips and minTripKm that were shown. The insurer can then see the trips I start for it, routes included. Never my other trips.',
  })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema() })
  @ApiResponse({ status: 409, description: 'I already answered, or the terms changed since I read them' })
  @HttpCode(HttpStatus.OK)
  @Post('accept')
  accept(@CurrentUser() driver: UserDocument, @Body({ schema: acceptTermsSchema }) dto: AcceptTermsDto) {
    return this.myInsuranceService.accept(driver, dto);
  }

  @ApiOperation({ summary: 'Refuse. This is final' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema() })
  @ApiResponse({ status: 409, description: 'I already answered' })
  @HttpCode(HttpStatus.OK)
  @Post('refuse')
  refuse(@CurrentUser() driver: UserDocument) {
    return this.myInsuranceService.refuse(driver);
  }

  @ApiOperation({ summary: 'Start a trip for my insurance company', description: 'The insurer can see this trip. One at a time.' })
  @ApiResponse({ status: 201, standardSchema: BaseResponseSchema(insuranceTripSchema) })
  @ApiResponse({
    status: 409,
    description: 'My application is not in progress, a trip is still unfinished, or no more are needed',
  })
  @Post('trips')
  startTrip(@CurrentUser() driver: UserDocument) {
    return this.myInsuranceService.startTrip(driver);
  }

  @ApiOperation({ summary: 'The trips I started for my insurance company, newest first' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(insuranceTripSchema.array()) })
  @Get('trips')
  listTrips(@CurrentUser() driver: UserDocument) {
    return this.myInsuranceService.listTrips(driver);
  }

  @ApiOperation({ summary: 'Accept the price', description: 'Send the yearlyPriceEgp that was shown. Insured for a year from today.' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema() })
  @ApiResponse({ status: 409, description: 'No price to answer, or it changed since I read it' })
  @HttpCode(HttpStatus.OK)
  @Post('offer/accept')
  acceptOffer(@CurrentUser() driver: UserDocument, @Body({ schema: offerSchema }) dto: OfferDto) {
    return this.myInsuranceService.acceptOffer(driver, dto);
  }

  @ApiOperation({ summary: 'Refuse the price; the insurer loses access to my trips. This is final' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema() })
  @ApiResponse({ status: 409, description: 'No price to answer' })
  @HttpCode(HttpStatus.OK)
  @Post('offer/refuse')
  refuseOffer(@CurrentUser() driver: UserDocument) {
    return this.myInsuranceService.refuseOffer(driver);
  }

  @ApiOperation({ summary: 'Stop after accepting; the insurer loses access to my trips. This is final' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema() })
  @ApiResponse({ status: 409, description: 'I did not accept, or the application is already closed' })
  @HttpCode(HttpStatus.OK)
  @Post('stop')
  stop(@CurrentUser() driver: UserDocument) {
    return this.myInsuranceService.stop(driver);
  }
}
