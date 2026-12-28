import { ConfigNames } from '@config/config.enum';
import { UploadsService } from './uploads.service';

describe('UploadsService', () => {
  const withSecret = (secret: string) =>
    new UploadsService({ getOrThrow: (name: string) => (name === ConfigNames.CLOUDINARY_API_SECRET ? secret : 'demo') } as never);

  // The signature is the example from Cloudinary's documentation
  it("checks Cloudinary's answer", () => {
    const file = { publicId: 'folder/file', version: 1234, signature: '7a3349cbb373e4812118d625047ede50b90e7b67' };
    expect(withSecret('b').isUploaded(file)).toBe(true);
    expect(withSecret('b').isUploaded({ ...file, publicId: 'folder/other' })).toBe(false);
    expect(withSecret('c').isUploaded(file)).toBe(false);
  });

  it('makes a signed link', () => {
    expect(withSecret('abcd').createLink('claim-1-image-2', 'image', 'png')).toBe(
      'https://res.cloudinary.com/demo/image/authenticated/s--pjaYE18h--/claim-1-image-2.png',
    );
  });

  it('allows one private file of the right kind, and never gives away the secret', () => {
    const { uploadUrl, fields } = withSecret('abcd').createPermit('claim-1', 'video');
    expect(uploadUrl).toBe('https://api.cloudinary.com/v1_1/demo/video/upload');
    expect(fields).toMatchObject({ public_id: 'claim-1', type: 'authenticated', overwrite: '0', allowed_formats: 'mp4,mov,webm' });
    expect(JSON.stringify(fields)).not.toContain('abcd');
  });
});
