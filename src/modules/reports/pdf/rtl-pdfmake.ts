// pdfmake-rtl ships no TypeScript types, so it's loaded with require
interface PdfMakeRtl {
  addFonts(fonts: object): void;
  createPdf(docDefinition: object): { write(filePath: string): Promise<void> };
}
const pdfMake: PdfMakeRtl = require('pdfmake-rtl');

export const rtlPdfMake: Pick<PdfMakeRtl, 'createPdf'> = {
  createPdf: (docDefinition) => pdfMake.createPdf(spaceNumbers(docDefinition) as object),
};

/**
 * pdfmake-rtl puts the space after a number on its wrong side: "29ديسمبر". Drawn as separate words, Arabic text with
 * numbers keeps its spaces.
 */
export function spaceNumbers(node: unknown): unknown {
  if (typeof node === 'string') return hasArabicAndNumber(node) ? { text: words(node) } : node;
  if (typeof node === 'function') return (...args: unknown[]): unknown => spaceNumbers(node(...args));
  if (Array.isArray(node)) return node.map(spaceNumbers);
  if (!node || typeof node !== 'object') return node;
  return Object.fromEntries(
    Object.entries(node).map(([key, value]: [string, unknown]) => {
      if (key === 'info') return [key, value];
      if (key === 'text' && typeof value === 'string') return [key, hasArabicAndNumber(value) ? words(value) : value];
      return [key, spaceNumbers(value)];
    }),
  );
}

const hasArabicAndNumber = (text: string) => /[\u0600-\u06FF]/.test(text) && /\d/.test(text);
const words = (text: string) => text.split(/( )/).map((word) => ({ text: word }));

// The fonts named in defaultStyle: Roboto for English, Cairo for Arabic. pdfmake can't render a font it wasn't given.
pdfMake.addFonts(require('pdfmake-rtl/fonts/Roboto'));
pdfMake.addFonts(require('pdfmake-rtl/fonts/Cairo'));
