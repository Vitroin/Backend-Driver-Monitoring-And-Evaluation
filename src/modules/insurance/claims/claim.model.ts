import type { FileKind } from '@Core/uploads/uploads.service';
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';

export enum ClaimStatus {
  OPEN = 'open', // claims staff are looking into it
  ACCEPTED = 'accepted',
  REJECTED = 'rejected',
}

export const MAX_EVIDENCE = 10;

/** A photo or video the client added to prove their case. The file itself is private, on Cloudinary. */
@Schema({ _id: false })
export class ClaimEvidence {
  @Prop({ type: String, required: true })
  publicId: string;

  @Prop({ type: String, required: true })
  kind: FileKind;

  @Prop({ type: String, required: true })
  format: string;

  // What it shows, in the client's words
  @Prop({ type: String, default: null })
  note: string | null;

  @Prop({ type: Date, required: true })
  addedAt: Date;
}
const ClaimEvidenceSchema = SchemaFactory.createForClass(ClaimEvidence);

/** Written by claims staff, for claims staff. The client never sees it. */
@Schema({ _id: false })
export class ClaimNote {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true })
  author: Types.ObjectId;

  @Prop({ type: String, required: true })
  text: string;

  @Prop({ type: Date, required: true })
  writtenAt: Date;
}
const ClaimNoteSchema = SchemaFactory.createForClass(ClaimNote);

/** An accident reported by an insured client. */
@Schema({ timestamps: true })
export class Claim {
  // The insurance company
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Organization', required: true })
  organization: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'InsuranceClient', required: true })
  client: Types.ObjectId;

  // The client's account
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true })
  driver: Types.ObjectId;

  @Prop({ type: Date, required: true })
  occurredAt: Date;

  @Prop({ type: String, required: true })
  place: string;

  @Prop({ type: String, required: true })
  description: string;

  @Prop({ type: [ClaimEvidenceSchema], default: [] })
  evidence: ClaimEvidence[];

  @Prop({ type: [ClaimNoteSchema], default: [] })
  notes: ClaimNote[];

  @Prop({ type: String, enum: ClaimStatus, default: ClaimStatus.OPEN })
  status: ClaimStatus;

  // Shown to the client; null while the claim is open
  @Prop({ type: String, default: null })
  decisionReason: string | null;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', default: null })
  decidedBy: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  decidedAt: Date | null;

  createdAt: Date;
}

export const ClaimSchema = SchemaFactory.createForClass(Claim);

// An insurer's claims, newest first
ClaimSchema.index({ organization: 1, createdAt: -1 });

// One accident is reported once, even if Send is pressed twice. Also finds a client's own claims
ClaimSchema.index({ driver: 1, occurredAt: -1 }, { name: 'one_claim_per_accident', unique: true });
