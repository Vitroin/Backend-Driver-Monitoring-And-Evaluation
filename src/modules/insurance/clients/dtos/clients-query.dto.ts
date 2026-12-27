import { z } from 'zod';
import { ClientStatus } from '../client.model';

// GET /insurance/clients
export const clientsQuerySchema = z.strictObject({
  status: z.enum(ClientStatus).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type ClientsQueryDto = z.infer<typeof clientsQuerySchema>;
