import { z } from 'zod';

/** A day without a time, "YYYY-MM-DD". Kept as text, so it can't shift by a day between time zones. */
export const calendarDateSchema = z.iso.date({ message: 'Must be a date like 2027-05-31' }).meta({ example: '2027-05-31' });

/** The calendar day in Egypt at this moment. Two calendar dates compare as text: "2027-05-31" < "2027-06-01". */
export const egyptDay = (date: Date): string => date.toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
