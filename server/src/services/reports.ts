import PDFDocument from 'pdfkit';

export interface Report { title: string; subtitle: string; simulated: boolean; columns: { label: string; width: number; align?: 'right' }[]; rows: (string | number)[][]; totals?: [string, string][] }

const cell = (v: string | number) => {
  let s = String(v ?? '');
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`; // stops spreadsheet formula injection
  return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const toCsv = (r: Report) => '﻿' + [...(r.simulated ? [['SIMULATED DATA - NO REAL MONEY']] : []), r.columns.map((c) => c.label), ...r.rows].map((l) => l.map(cell).join(',')).join('\r\n');

export function toPdf(r: Report): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40, info: { Title: r.title, Author: 'NextDrop' } });
    const chunks: Buffer[] = [];
    doc.on('data', (c) => chunks.push(c)).on('end', () => resolve(Buffer.concat(chunks))).on('error', reject);
    const latin = (v: string | number) => String(v ?? '').replace(/[^\x20-\xFF]/g, '?'); // built-in PDF fonts are Latin-only
    doc.font('Helvetica-Bold').fontSize(20).text('NextDrop').fontSize(14).text(latin(r.title));
    doc.font('Helvetica').fontSize(9).fillColor('#555').text(latin(r.subtitle));
    if (r.simulated) doc.fillColor('#b0005a').text('DONNEES SIMULEES - AUCUN ARGENT REEL / SIMULATED DATA');
    doc.moveDown(1.2);
    const row = (cells: (string | number)[], bold = false) => {
      if (doc.y > 780) doc.addPage();
      const y = doc.y;
      let x = 40;
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8).fillColor('#111');
      r.columns.forEach((c, i) => { doc.text(latin(cells[i]), x, y, { width: c.width - 6, align: c.align ?? 'left', lineBreak: false, ellipsis: true, height: 10 }); x += c.width; });
      doc.moveTo(40, y + 13).lineTo(555, y + 13).lineWidth(0.4).strokeColor(bold ? '#111' : '#ddd').stroke();
      doc.x = 40; doc.y = y + 17;
    };
    row(r.columns.map((c) => c.label), true);
    r.rows.forEach((x) => row(x));
    if (r.totals) { doc.moveDown(1); for (const [k, v] of r.totals) doc.font('Helvetica-Bold').fontSize(10).fillColor('#111').text(latin(`${k}:  ${v}`), 40); }
    doc.end();
  });
}
