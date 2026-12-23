import { z } from 'zod';

// The 17 letters used on Egyptian plates since 2008. The others are left out because they look alike.
const LETTERS = 'أبجدرسصطعفقلمنهوى';

// 1-3 letters and 1-4 digits (no zero), typed in either order once spaces are removed
const LETTERS_FIRST = new RegExp(`^([${LETTERS}]{1,3})([1-9]{1,4})$`);
const DIGITS_FIRST = new RegExp(`^([1-9]{1,4})([${LETTERS}]{1,3})$`);

/** One stored form per plate, e.g. "س ص ع 1234", however it was typed. null if it isn't an Egyptian plate. */
export function normalizeEgyptianPlate(input: string): string | null {
  const compact = input
    .replace(/[\s\-ـ]/g, '') // spaces, dashes and the stretching line in هـ
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[اإآ]/g, 'أ')
    .replace(/[يی]/g, 'ى');

  const lettersFirst = LETTERS_FIRST.exec(compact);
  const digitsFirst = DIGITS_FIRST.exec(compact);
  const letters = lettersFirst?.[1] ?? digitsFirst?.[2];
  const digits = lettersFirst?.[2] ?? digitsFirst?.[1];
  return letters && digits ? `${[...letters].join(' ')} ${digits}` : null;
}

export const egyptianPlateSchema = z
  .string()
  .max(30)
  .transform((value, ctx) => {
    const plate = normalizeEgyptianPlate(value);
    if (plate) return plate;
    ctx.addIssue({ code: 'custom', message: 'Must be an Egyptian plate: 1-3 Arabic letters and 1-4 digits, e.g. س ص ع 1234' });
    return z.NEVER;
  })
  .meta({ description: 'Egyptian plate: 1-3 Arabic letters and 1-4 digits (١٢٣ or 123)', example: 'س ص ع 1234' });
