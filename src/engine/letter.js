const PDFDocument = require('pdfkit');
const { Document, Packer, Paragraph, TextRun, AlignmentType } = require('docx');
const paras = t => String(t || '').replace(/\r/g, '').split(/\n{2,}/).map(s => s.trim()).filter(Boolean);
const today = () => new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
function pdf(d) {
  return new Promise((resolve, reject) => {
    try {
      const M = 56, doc = new PDFDocument({ size: 'A4', margins: { top: M, bottom: M, left: M, right: M }, info: { Title: d.name + ' Cover Letter', Author: d.name } });
      const b = []; doc.on('data', x => b.push(x)); doc.on('end', () => resolve(Buffer.concat(b))); doc.on('error', reject);
      const W = doc.page.width - 2 * M;
      doc.font('Helvetica-Bold').fontSize(16).fillColor('#111827').text(d.name, M, M, { width: W });
      if (d.contact.length) doc.font('Helvetica').fontSize(9.5).fillColor('#4b5563').text(d.contact.join('  |  '), { width: W });
      doc.moveDown(1.2).font('Helvetica').fontSize(10.5).fillColor('#111827').text(today());
      const to = [d.recipient, d.company].filter(Boolean); if (to.length) { doc.moveDown(.6); to.forEach(t => doc.text(t)); }
      doc.moveDown(1);
      paras(d.text).forEach(p => { doc.font('Helvetica').fontSize(10.5).fillColor('#111827').text(p, { width: W, lineGap: 3, align: 'left' }); doc.moveDown(.8); });
      doc.end();
    } catch (e) { reject(e); }
  });
}
function docx(d) {
  const ch = [new Paragraph({ children: [new TextRun({ text: d.name, bold: true, size: 32 })] })];
  if (d.contact.length) ch.push(new Paragraph({ children: [new TextRun({ text: d.contact.join('  |  '), size: 19, color: '4B5563' })] }));
  ch.push(new Paragraph({ spacing: { before: 300 }, children: [new TextRun({ text: today(), size: 22 })] }));
  [d.recipient, d.company].filter(Boolean).forEach(t => ch.push(new Paragraph({ children: [new TextRun({ text: t, size: 22 })] })));
  paras(d.text).forEach((p, i) => ch.push(new Paragraph({ spacing: { before: i === 0 ? 240 : 0, after: 160, line: 300 }, alignment: AlignmentType.LEFT, children: p.split('\n').flatMap((l, j) => [new TextRun({ text: l, size: 22, break: j ? 1 : 0 })]) })));
  return Packer.toBuffer(new Document({ creator: 'CV TOSHA', title: d.name + ' Cover Letter', styles: { default: { document: { run: { font: 'Calibri', size: 22 } } } }, sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } }, children: ch }] }));
}
module.exports = { pdf, docx };
