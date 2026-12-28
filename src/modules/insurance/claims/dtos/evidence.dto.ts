import { FILE_FORMATS } from '@Core/uploads/uploads.service';
import { z } from 'zod';

// POST /me/insurance/claims/:claimId/evidence/permit
export const evidencePermitSchema = z.strictObject({ kind: z.enum(['image', 'video']) });
export type EvidencePermitDto = z.infer<typeof evidencePermitSchema>;

// POST /me/insurance/claims/:claimId/evidence: Cloudinary's answer to the upload, plus an optional note
export const addEvidenceSchema = z.strictObject({
  publicId: z.string().max(200).meta({ description: "Cloudinary's public_id" }),
  version: z.number().int().positive(),
  format: z.enum([...FILE_FORMATS.image, ...FILE_FORMATS.video]),
  signature: z.string().max(200),
  note: z.string().trim().min(1).max(300).nullable().default(null).meta({ example: 'My dashcam, front view' }),
});
export type AddEvidenceDto = z.infer<typeof addEvidenceSchema>;
