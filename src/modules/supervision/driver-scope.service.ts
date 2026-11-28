import { UserRole } from "@common/enums";
import { EMPLOYEE_ROLES, OWNER_ROLES } from "@modules/organizations/organizations.enum";
import { Injectable } from "@nestjs/common";
import { SupervisionRepository } from "./supervision.repository";

const OWNERS = new Set<UserRole>(Object.values(OWNER_ROLES))
const EMPLOYEES = new Set<UserRole>(Object.values(EMPLOYEE_ROLES))

@Injectable()
export class DriverScopeService{
  constructor(private readonly supervisionRepository: SupervisionRepository) {}
  
  // async resolve(viewer: TripViewer): Promise<DriverScope>{
    
  // }
}