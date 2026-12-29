import { z } from 'zod';

export const reportLanguageQuerySchema = z.strictObject({
  language: z.enum(['en', 'ar']).default('en'),
});
/** Without a language, the one of the viewer's account. */
export const tripReportQuerySchema = z.strictObject({ language: z.enum(['en', 'ar']).optional() });
export type TripReportQueryDto = z.infer<typeof tripReportQuerySchema>;
export type ReportQueryDto = z.infer<typeof reportLanguageQuerySchema>;
