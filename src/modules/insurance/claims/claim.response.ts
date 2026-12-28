import { objectIdSchema } from '@common/types';
import type { UploadsService } from '@Core/uploads/uploads.service';
import { paginationSchema } from '@modules/trips/response';
import { z } from 'zod';
import { ClaimStatus, type Claim } from './claim.model';
import type { ClaimRow } from './claims.repository';

/** What the client sees of their own claim. */
export const myClaimSchema = z.object({
  _id: objectIdSchema,
  occurredAt: z.iso.datetime(),
  place: z.string().meta({ example: '6 October Bridge, towards Nasr City' }),
  description: z.string(),
  evidence: z.array(
    z.object({
      kind: z.enum(['image', 'video']),
      url: z.url().meta({ description: 'Opens the private file. Do not share it' }),
      note: z.string().nullable().meta({ example: 'My dashcam, front view' }),
      addedAt: z.iso.datetime(),
    }),
  ),
  status: z.enum(ClaimStatus),
  decisionReason: z.string().nullable().meta({ description: 'null while the claim is open' }),
  decidedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});
export type MyClaimDto = z.infer<typeof myClaimSchema>;

/** What claims staff see: also who the client is, and the staff's own notes. */
export const claimSchema = myClaimSchema.extend({
  client: z.object({
    _id: objectIdSchema.nullable(),
    name: z.string().nullable().meta({ example: 'Youssef Nabil' }),
    email: z.string().nullable(),
    car: z.string().nullable().meta({ example: 'Hyundai Elantra 2022, white' }),
  }),
  notes: z.array(z.object({ author: z.string().nullable(), text: z.string(), writtenAt: z.iso.datetime() })),
});
export type ClaimDto = z.infer<typeof claimSchema>;

export const claimsPageSchema = z.object({ claims: z.array(claimSchema), pagination: paginationSchema });
export type ClaimsPageDto = z.infer<typeof claimsPageSchema>;

export const claimCountsSchema = z.object({
  total: z.number().int().meta({ example: 9 }),
  byStatus: z.record(z.enum(ClaimStatus), z.number().int()).meta({ description: 'open = waiting for our decision' }),
});
export type ClaimCountsDto = z.infer<typeof claimCountsSchema>;

//
export function toClaimForClient(
  claim: Omit<Claim, 'driver' | 'client' | 'notes'> & { _id: unknown },
  uploads: UploadsService,
): MyClaimDto {
  const { _id, occurredAt, place, description, evidence, status, decisionReason, decidedAt, createdAt } = claim;
  return {
    _id: String(_id),
    occurredAt: occurredAt.toISOString(),
    place,
    description,
    evidence: evidence.map(({ publicId, kind, format, note, addedAt }) => ({
      kind,
      url: uploads.createLink(publicId, kind, format),
      note,
      addedAt: addedAt.toISOString(),
    })),
    status,
    decisionReason,
    decidedAt: decidedAt?.toISOString() ?? null,
    createdAt: createdAt.toISOString(),
  };
}
export function toClaimForStaff(claim: ClaimRow, uploads: UploadsService): ClaimDto {
  const { driver, client, notes } = claim;
  return {
    ...toClaimForClient(claim, uploads),
    client: {
      _id: client?._id.toString() ?? null,
      name: driver?.fullName ?? null,
      email: driver?.email ?? null,
      car: client?.car ?? null,
    },
    notes: notes.map(({ author, text, writtenAt }) => ({
      author: author?.fullName ?? null,
      text,
      writtenAt: writtenAt.toISOString(),
    })),
  };
}
