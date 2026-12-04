/** Count pages in a PDF buffer. */
export function countPdfPages(buf) {
  return (Buffer.from(buf).toString('latin1').match(/\/Type\s*\/Page(?![a-z])/g) || []).length;
}

/** The first page size in millimetres, from the MediaBox. Null when absent. */
export function pdfPageSizeMm(buf) {
  const m = Buffer.from(buf).toString('latin1').match(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/);
  const pt = 72 / 25.4;
  return m ? [Number(m[1]) / pt, Number(m[2]) / pt] : null;
}
