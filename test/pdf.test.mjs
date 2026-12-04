import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countPdfPages, pdfPageSizeMm } from '../src/pdf.mjs';

const pdf = (...objects) => Buffer.from(`%PDF-1.4\n${objects.join('\n')}\n%%EOF`, 'latin1');

test('countPdfPages counts /Type /Page and ignores /Type /Pages', () => {
  const buf = pdf('1 0 obj << /Type /Pages /Count 2 >>', '2 0 obj << /Type /Page >>', '3 0 obj <</Type/Page>>');
  assert.equal(countPdfPages(buf), 2);
});

test('countPdfPages returns 0 for a buffer with no pages', () => {
  assert.equal(countPdfPages(pdf('1 0 obj << /Type /Catalog >>')), 0);
});

test('pdfPageSizeMm reads the MediaBox', () => {
  const [w, h] = pdfPageSizeMm(pdf('<< /Type /Page /MediaBox [0 0 595.28 841.89] >>'));
  assert.ok(Math.abs(w - 210) < 0.1 && Math.abs(h - 297) < 0.1);
  assert.equal(pdfPageSizeMm(pdf('<< /Type /Page >>')), null);
});
