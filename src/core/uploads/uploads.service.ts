import { ConfigNames } from '@config';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { v2 as cloudinary } from 'cloudinary';

/** Cloudinary's names for the two kinds of files. */
export type FileKind = 'image' | 'video';

export const FILE_FORMATS = {
  image: ['jpg', 'jpeg', 'png', 'webp', 'heic'],
  video: ['mp4', 'mov', 'webm'],
} as const satisfies Record<FileKind, readonly string[]>;

/** What Cloudinary answers after an upload, as far as we need it. */
export type UploadedFile = { publicId: string; version: number; signature: string };

/**
 * Private files on Cloudinary. The browser uploads straight to Cloudinary, so large videos never pass through this
 * server: it only signs what may be uploaded, checks the answer, and makes the links to view the file.
 */
@Injectable()
export class UploadsService {
  private readonly cloudName: string;
  private readonly apiKey: string;
  private readonly apiSecret: string;

  constructor(config: ConfigService) {
    this.cloudName = config.getOrThrow<string>(ConfigNames.CLOUDINARY_CLOUD_NAME);
    this.apiKey = config.getOrThrow<string>(ConfigNames.CLOUDINARY_API_KEY);
    this.apiSecret = config.getOrThrow<string>(ConfigNames.CLOUDINARY_API_SECRET);
  }

  /** Permission to upload one file under this name, for one hour. Send the fields and the file as form data to uploadUrl. */
  createPermit(publicId: string, kind: FileKind): { uploadUrl: string; fields: Record<string, string> } {
    const fields = {
      allowed_formats: FILE_FORMATS[kind].join(','),
      overwrite: '0', // the permit can't be used again to replace the file
      public_id: publicId,
      timestamp: String(Math.floor(Date.now() / 1000)),
      type: 'authenticated', // nobody can open the file without a link from createLink()
    };
    return {
      uploadUrl: `https://api.cloudinary.com/v1_1/${this.cloudName}/${kind}/upload`,
      fields: { ...fields, api_key: this.apiKey, signature: this.sign(fields) },
    };
  }

  /** Did Cloudinary really receive this file? Its answer is signed with our secret, so a made-up one fails. */
  isUploaded({ publicId, version, signature }: UploadedFile): boolean {
    return signature === this.sign({ public_id: publicId, version: String(version) });
  }

  /** A link to view a private file. Anyone who has the link can open it, so only send it to people who may see the file. */
  createLink(publicId: string, kind: FileKind, format: string): string {
    return cloudinary.url(publicId, {
      cloud_name: this.cloudName,
      api_secret: this.apiSecret,
      resource_type: kind,
      type: 'authenticated',
      format,
      sign_url: true,
      secure: true,
      force_version: false,
      urlAnalytics: false,
    });
  }

  private sign(fields: Record<string, string>): string {
    return cloudinary.utils.api_sign_request(fields, this.apiSecret);
  }
}
