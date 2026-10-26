const PDFDocument = require('pdfkit');
function renderPdf(d, tpl) {
  return new Promise((resolve, reject) => {
    try {
      const c = (tpl && tpl.config) || {}, serif = c.font === 'serif';
      const R = serif ? 'Times-Roman' : 'Helvetica', B = serif ? 'Times-Bold' : 'Helvetica-Bold', I = serif ? 'Times-Italic' : 'Helvetica-Oblique';
      const M = 44, accent = c.accent || '#111827', ink = '#111827', grey = '#4b5563';
      const pdf = new PDFDocument({ size: 'A4', margins: { top: M, bottom: M + 10, left: M, right: M }, bufferPages: true, info: { Title: `${d.name} - ${d.title || 'CV'}`, Author: d.name } });
      const bufs = []; pdf.on('data', b => bufs.push(b)); pdf.on('end', () => resolve(Buffer.concat(bufs))); pdf.on('error', reject);
      const W = pdf.page.width - 2 * M, k = c.scale || 1, fs = n => n * k;
      let photo = null;
      if (d.photo) { const m = d.photo.match(/^data:image\/(?:jpeg|png);base64,(.+)$/); if (m) photo = Buffer.from(m[1], 'base64'); }
      const center = c.align === 'center' && !photo && !c.band, align = center ? 'center' : 'left', hw = photo ? W - 88 : W;
      const cNameC = c.band ? '#ffffff' : ink, cRole = c.band ? '#e5e7eb' : accent, cCt = c.band ? '#e5e7eb' : grey;
      let top = pdf.y;
      if (c.band) {
        const m = (f, sz, t) => pdf.font(f).fontSize(fs(sz)).heightOfString(t, { width: hw });
        let hh = m(B, c.nameSize || 22, d.name) + (d.title ? 16 : 0) + (d.contact.length ? m(R, 9.5, d.contact.join('  |  ')) + 3 : 0) + (d.details.length ? m(R, 9.5, d.details.join('  |  ')) + 2 : 0);
        const bandH = Math.max(hh + 40, photo ? 104 : 0);
        pdf.rect(0, 0, pdf.page.width, bandH).fill(accent); top = 20; pdf.y = top; pdf.__bandH = bandH;
      }
      if (photo) { try { pdf.image(photo, M + W - 72, top, { fit: [72, 72] }); } catch { photo = null; } }
      pdf.fillColor(cNameC).font(B).fontSize(fs(c.nameSize || 22)).text(d.name, M, top, { width: hw, align });
      if (d.title) pdf.font(R).fontSize(fs(12)).fillColor(cRole).text(d.title, M, pdf.y + 1, { width: hw, align });
      if (d.contact.length) pdf.font(R).fontSize(fs(9.5)).fillColor(cCt).text(d.contact.join('  |  '), M, pdf.y + 3, { width: hw, align });
      if (d.details.length) pdf.font(R).fontSize(fs(9.5)).fillColor(cCt).text(d.details.join('  |  '), M, pdf.y + 2, { width: hw, align });
      if (photo && pdf.y < top + 78) pdf.y = top + 78;
      if (c.band) pdf.y = Math.max(pdf.y, pdf.__bandH) + 2;
      const room = h => { if (pdf.y + h > pdf.page.height - M - 10) pdf.addPage(); };
      for (const s of d.sections) {
        room(70); pdf.y += 9;
        const y = pdf.y, t = s.title.toUpperCase();
        if (c.heading === 'bar') { pdf.rect(M, y, W, 17).fill(accent); pdf.fillColor('#ffffff').font(B).fontSize(fs(10)).text(t, M + 6, y + 4, { width: W - 12 }); pdf.y = y + 23; }
        else { pdf.fillColor(accent).font(B).fontSize(fs(10.5)).text(t, M, y, { width: W }); if (c.heading !== 'plain') { const ly = pdf.y + 1; pdf.moveTo(M, ly).lineTo(M + W, ly).lineWidth(1).strokeColor(accent).stroke(); pdf.y = ly + 5; } else pdf.y += 3; }
        for (const it of s.items) {
          if (it.t === 'para') { room(30); pdf.font(R).fontSize(fs(10)).fillColor(ink).text(it.text, M, pdf.y, { width: W, lineGap: 2 }); pdf.y += 3; }
          else if (it.t === 'kv') { room(20); pdf.font(B).fontSize(fs(10)).fillColor(ink).text(it.label + ': ', M, pdf.y, { continued: true, width: W, lineGap: 1.5 }); pdf.font(R).text(it.value); pdf.y += 2; }
          else if (it.t === 'bullets' || it.t === 'entry') {
            if (it.t === 'entry') {
              room(46); const y0 = pdf.y;
              pdf.font(B).fontSize(fs(10.5)).fillColor(ink).text(it.title, M, y0, { width: W - 115 }); const y1 = pdf.y;
              if (it.date) pdf.font(R).fontSize(fs(9.5)).fillColor(grey).text(it.date, M, y0, { width: W, align: 'right' });
              pdf.y = Math.max(y1, pdf.y);
              if (it.sub) pdf.font(I).fontSize(fs(10)).fillColor(grey).text(it.sub, M, pdf.y, { width: W });
            }
            for (const b of it.bullets || []) {
              room(16); const by = pdf.y;
              pdf.circle(M + 6, by + 5, 1.4).fill(ink);
              pdf.fillColor(ink).font(R).fontSize(fs(10)).text(b, M + 16, by, { width: W - 16, lineGap: 1.5 });
            }
            if (it.note) pdf.font(R).fontSize(fs(9)).fillColor(grey).text(it.note, M, pdf.y + 1, { width: W });
            pdf.y += 6;
          }
        }
      }
      {
        const r = pdf.bufferedPageRange();
        for (let i = r.start; i < r.start + r.count; i++) {
          pdf.switchToPage(i); const mb = pdf.page.margins.bottom; pdf.page.margins.bottom = 0;
          if (d.footer) pdf.font(R).fontSize(8).fillColor('#9ca3af').text(d.footer, M, pdf.page.height - 26, { width: W, align: 'center', lineBreak: false });
          if (r.count > 1) pdf.font(R).fontSize(8).fillColor('#9ca3af').text(`Page ${i + 1} of ${r.count}`, M, pdf.page.height - 26, { width: W, align: 'right', lineBreak: false });
          pdf.page.margins.bottom = mb;
        }
      }
      pdf.end();
    } catch (e) { reject(e); }
  });
}
module.exports = { renderPdf };
