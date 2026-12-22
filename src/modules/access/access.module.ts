import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Supervision, SupervisionSchema } from '@modules/supervision/supervision.model';
import { SupervisionRepository } from '@modules/supervision/supervision.repository';
import { UsersModule } from '@modules/users/users.module';
import { AccessService } from './access.service';

// Access rules in one place: what a user may do (permissions.ts, PermissionsGuard, @RequiredPermissions)
// and whom they may see (AccessService + driver-scope.ts).
// It imports no feature module that uses it (organizations, supervision, trips, reports), so there is no cycle.
// The supervisions model is registered here too because AccessService reads it; SupervisionModule still owns
// writing it (assign / unassign).
@Module({
  imports: [MongooseModule.forFeature([{ name: Supervision.name, schema: SupervisionSchema }]), UsersModule],
  providers: [AccessService, SupervisionRepository],
  exports: [AccessService],
})
export class AccessModule {}
