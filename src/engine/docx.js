const { Document, Packer, Paragraph, TextRun, TabStopType, BorderStyle, AlignmentType, ImageRun, ShadingType } = require('docx');
async function renderDocx(d, tpl) {
  const c = (tpl && tpl.config) || {}, accent = (c.accent || '#111827').replace('#', ''), font = c.font === 'serif' ? 'Times New Roman' : 'Calibri';
  const RIGHT = 10100, ch = [];
  const center = c.align === 'center', band = !!c.band, sh = band ? { shading: { type: ShadingType.CLEAR, color: 'auto', fill: accent } } : {}, wc = band ? 'FFFFFF' : undefined;
  if (d.photo) {
    const m = d.photo.match(/^data:image\/(?:jpeg|png);base64,(.+)$/);
    if (m) ch.push(new Paragraph({ alignment: AlignmentType.RIGHT, children: [new ImageRun({ data: Buffer.from(m[1], 'base64'), transformation: { width: 80, height: 80 } })] }));
  }
  const al = center && !d.photo ? AlignmentType.CENTER : AlignmentType.LEFT;
  ch.push(new Paragraph({ alignment: al, ...sh, children: [new TextRun({ text: d.name, bold: true, size: 44, color: wc })] }));
  if (d.title) ch.push(new Paragraph({ alignment: al, ...sh, children: [new TextRun({ text: d.title, color: wc || accent, size: 24 })] }));
  if (d.contact.length) ch.push(new Paragraph({ alignment: al, spacing: { before: 60 }, ...sh, children: [new TextRun({ text: d.contact.join('  |  '), size: 19, color: wc || '4B5563' })] }));
  if (d.details.length) ch.push(new Paragraph({ alignment: al, ...sh, children: [new TextRun({ text: d.details.join('  |  '), size: 19, color: wc || '4B5563' })] }));
  for (const s of d.sections) {
    ch.push(new Paragraph({ keepNext: true, spacing: { before: 240, after: 80 }, border: c.heading === 'plain' ? undefined : { bottom: { style: BorderStyle.SINGLE, size: 6, color: accent, space: 1 } }, children: [new TextRun({ text: s.title.toUpperCase(), bold: true, color: accent, size: 22 })] }));
    for (const it of s.items) {
      if (it.t === 'para') ch.push(new Paragraph({ spacing: { after: 60 }, children: [new TextRun({ text: it.text, size: 21 })] }));
      else if (it.t === 'kv') ch.push(new Paragraph({ spacing: { after: 40 }, children: [new TextRun({ text: it.label + ': ', bold: true, size: 21 }), new TextRun({ text: it.value, size: 21 })] }));
      else {
        if (it.t === 'entry') {
          ch.push(new Paragraph({ keepNext: true, spacing: { before: 100 }, tabStops: [{ type: TabStopType.RIGHT, position: RIGHT }], children: [new TextRun({ text: it.title, bold: true, size: 22 }), ...(it.date ? [new TextRun({ text: '\t' + it.date, size: 19, color: '4B5563' })] : [])] }));
          if (it.sub) ch.push(new Paragraph({ keepNext: !!(it.bullets.length || it.note), children: [new TextRun({ text: it.sub, italics: true, size: 21, color: '4B5563' })] }));
        }
        for (const b of it.bullets || []) ch.push(new Paragraph({ bullet: { level: 0 }, spacing: { after: 20 }, children: [new TextRun({ text: b, size: 21 })] }));
        if (it.note) ch.push(new Paragraph({ children: [new TextRun({ text: it.note, size: 18, color: '4B5563' })] }));
      }
    }
  }
  if (d.footer) ch.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 300 }, children: [new TextRun({ text: d.footer, size: 16, color: '9CA3AF' })] }));
  const doc = new Document({ creator: 'CV TOSHA', title: d.name + ' CV', styles: { default: { document: { run: { font, size: 21 } } } }, sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 900, bottom: 900, left: 900, right: 900 } } }, children: ch }] });
  return Packer.toBuffer(doc);
}
module.exports = { renderDocx };
