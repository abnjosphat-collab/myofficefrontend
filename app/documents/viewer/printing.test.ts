// app/documents/viewer/printing.test.ts — named-page sizing for drawn Word files: each authored section
// size (CSS px at 96/inch) becomes its own @page, portrait and landscape side by side, with no margin
// (the section carries its own page margins as padding). Nothing is shrunk to fit a default paper size.
import { describe, expect, it } from 'vitest';
import { docxPrintCss } from './printing';

describe('docxPrintCss', () => {
  it('gives an A4 portrait section its authored size', () => {
    const { css, pageNames } = docxPrintCss([{ width: 794, height: 1123 }]);
    expect(pageNames).toEqual(['docxpg0']);
    expect(css).toContain('@page{size:210.1mm 297.1mm;margin:0}');
    expect(css).toContain('@page docxpg0{size:210.1mm 297.1mm;margin:0}');
    expect(css).toContain('.docxpg0{page:docxpg0}');
  });

  it('keeps a following landscape section on landscape paper instead of clipping it onto portrait', () => {
    const { css, pageNames } = docxPrintCss([
      { width: 794, height: 1123 },
      { width: 1123, height: 794 },
    ]);
    expect(pageNames).toEqual(['docxpg0', 'docxpg1']);
    expect(css).toContain('@page docxpg1{size:297.1mm 210.1mm;margin:0}');
    expect(css).toContain('.docxpg1{page:docxpg1}');
  });

  it('shares one named page between sections of the same size', () => {
    const { css, pageNames } = docxPrintCss([
      { width: 794, height: 1123 },
      { width: 794, height: 1123 },
      { width: 794, height: 1123 },
    ]);
    expect(pageNames).toEqual(['docxpg0', 'docxpg0', 'docxpg0']);
    expect(css.match(/@page docxpg0/g)).toHaveLength(1);
  });

  it('is empty for a file with no sections', () => {
    expect(docxPrintCss([])).toEqual({ css: '', pageNames: [] });
  });
});
