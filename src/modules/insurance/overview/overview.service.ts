import type { DataResponseDto } from '@common';
import { Permission } from '@common/enums';
import { effectivePermissions, type Viewer } from '@modules/access';
import { Injectable } from '@nestjs/common';
import { ClaimsService } from '../claims/claims.service';
import { ClientsService } from '../clients/clients.service';
import type { OverviewDto } from './overview.response';

/** An insurance company at a glance. Each employee gets only the parts they may work on. */
@Injectable()
export class OverviewService {
  constructor(
    private readonly clientsService: ClientsService,
    private readonly claimsService: ClaimsService,
  ) {}

  async get(employee: Viewer): Promise<DataResponseDto<OverviewDto>> {
    const permissions = effectivePermissions(employee);
    const [clients, claims] = await Promise.all([
      permissions.includes(Permission.DRIVERS_VIEW) ? this.clientsService.count(employee) : null,
      permissions.includes(Permission.CLAIMS_MANAGE) ? this.claimsService.count(employee) : null,
    ]);
    return { message: 'Insurance overview', data: { clients, claims } };
  }
}
