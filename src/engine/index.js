const { build } = require('./layout');
const { renderHtml } = require('./html');
const { renderPdf } = require('./pdf');
const { renderDocx } = require('./docx');

/** Template configs inspired by popular resume layouts (Classic, ATS, two-column, creative).
 *  All designs are original to CV TOSHA — not copies of third-party CSS. */
const TEMPLATES = [
  // —— ATS / simple ——
  { id: 'ats-classic', name: 'ATS Classic', category: 'ATS', config: { font: 'sans', accent: '#111827', heading: 'rule', align: 'left', layout: 'single' }, ats: true, premium: false },
  { id: 'prime-ats', name: 'Prime ATS', category: 'ATS', config: { font: 'sans', accent: '#0f172a', heading: 'rule', align: 'left', layout: 'single', nameSize: 22 }, ats: true, premium: false },
  { id: 'pure-ats', name: 'Pure ATS', category: 'ATS', config: { font: 'sans', accent: '#1e293b', heading: 'plain', align: 'left', layout: 'single' }, ats: true, premium: false },
  { id: 'simple-ats', name: 'Simple ATS', category: 'ATS', config: { font: 'sans', accent: '#334155', heading: 'rule', align: 'left', layout: 'single', scale: 0.98 }, ats: true, premium: false },
  { id: 'precision-ats', name: 'Precision ATS', category: 'ATS', config: { font: 'sans', accent: '#0a6b4a', heading: 'rule', align: 'left', layout: 'single', showLevels: true }, ats: true, premium: false },
  { id: 'header-ats', name: 'Header ATS', category: 'ATS', config: { font: 'sans', accent: '#0b2545', heading: 'rule', align: 'left', layout: 'single', band: true }, ats: true, premium: false },

  // —— Classic / professional ——
  { id: 'classic', name: 'Classic', category: 'CLASSIC', config: { font: 'serif', accent: '#1f2937', heading: 'rule', align: 'left', layout: 'single', nameSize: 26 }, ats: true, premium: false },
  { id: 'traditional', name: 'Traditional', category: 'CLASSIC', config: { font: 'serif', accent: '#111827', heading: 'plain', align: 'left', layout: 'single', nameSize: 24 }, ats: true, premium: false },
  { id: 'professional', name: 'Professional', category: 'PROFESSIONAL', config: { font: 'sans', accent: '#1d4ed8', heading: 'rule', align: 'left', layout: 'single' }, ats: true, premium: false },
  { id: 'corporate', name: 'Corporate', category: 'PROFESSIONAL', config: { font: 'sans', accent: '#0f172a', heading: 'bar', align: 'left', layout: 'single', timeline: true }, ats: true, premium: false },
  { id: 'executive', name: 'Executive', category: 'EXECUTIVE', config: { font: 'serif', accent: '#1e3a8a', heading: 'rule', align: 'center', layout: 'single', nameSize: 26 }, ats: true, premium: false },
  { id: 'authority', name: 'Authority', category: 'EXECUTIVE', config: { font: 'sans', accent: '#0b2545', heading: 'bar', align: 'left', layout: 'single', band: true, nameSize: 25 }, ats: true, premium: false },
  { id: 'harmonized', name: 'Harmonized', category: 'PROFESSIONAL', config: { font: 'sans', accent: '#356618', heading: 'rule', align: 'left', layout: 'single' }, ats: true, premium: false },

  // —— Minimal / clean ——
  { id: 'minimal', name: 'Minimal', category: 'MINIMAL', config: { font: 'sans', accent: '#374151', heading: 'plain', align: 'left', layout: 'single' }, ats: true, premium: false },
  { id: 'minimalist', name: 'Minimalist', category: 'MINIMAL', config: { font: 'sans', accent: '#64748b', heading: 'plain', align: 'left', layout: 'single', scale: 0.96 }, ats: true, premium: false },
  { id: 'clean', name: 'Clean', category: 'MINIMAL', config: { font: 'sans', accent: '#0f766e', heading: 'rule', align: 'left', layout: 'single' }, ats: true, premium: false },
  { id: 'essential', name: 'Essential', category: 'MINIMAL', config: { font: 'sans', accent: '#475569', heading: 'rule', align: 'left', layout: 'single', scale: 0.95 }, ats: true, premium: false },
  { id: 'compact', name: 'Compact', category: 'MINIMAL', config: { font: 'sans', accent: '#111827', heading: 'rule', align: 'left', layout: 'single', scale: 0.9 }, ats: true, premium: false },
  { id: 'industrial', name: 'Industrial', category: 'MINIMAL', config: { font: 'sans', accent: '#44403c', heading: 'bar', align: 'left', layout: 'single' }, ats: true, premium: false },

  // —— Modern / two-column ——
  { id: 'modern', name: 'Modern', category: 'MODERN', config: { font: 'sans', accent: '#0a6b4a', heading: 'bar', align: 'left', layout: 'sidebar', sidebar: 'left', showLevels: true }, ats: false, premium: false },
  { id: 'clear', name: 'Clear', category: 'MODERN', config: { font: 'sans', accent: '#0369a1', heading: 'plain', align: 'left', layout: 'sidebar', sidebar: 'left', band: true }, ats: false, premium: false },
  { id: 'balanced', name: 'Balanced', category: 'MODERN', config: { font: 'sans', accent: '#7c3aed', heading: 'rule', align: 'left', layout: 'sidebar', sidebar: 'right' }, ats: false, premium: false },
  { id: 'two-column', name: 'Two Column', category: 'MODERN', config: { font: 'sans', accent: '#0e7490', heading: 'rule', align: 'left', layout: 'sidebar', sidebar: 'left', showLevels: true }, ats: false, premium: false },
  { id: 'defined', name: 'Defined', category: 'MODERN', config: { font: 'sans', accent: '#be123c', heading: 'bar', align: 'left', layout: 'sidebar', sidebar: 'left' }, ats: false, premium: false },
  { id: 'tech', name: 'Tech', category: 'MODERN', config: { font: 'sans', accent: '#2563eb', heading: 'rule', align: 'left', layout: 'sidebar', sidebar: 'left', showLevels: true }, ats: false, premium: false },
  { id: 'navy-band', name: 'Navy Band', category: 'MODERN', config: { font: 'sans', accent: '#0b2545', heading: 'rule', align: 'left', layout: 'single', band: true }, ats: true, premium: false },

  // —— Creative / bold ——
  { id: 'vivid', name: 'Vivid', category: 'CREATIVE', config: { font: 'sans', accent: '#c026d3', heading: 'bar', align: 'left', layout: 'sidebar', sidebar: 'left' }, ats: false, premium: false },
  { id: 'polished', name: 'Polished', category: 'CREATIVE', config: { font: 'sans', accent: '#b45309', heading: 'rule', align: 'left', layout: 'single', nameSize: 25 }, ats: true, premium: false },
  { id: 'elegant', name: 'Elegant', category: 'CREATIVE', config: { font: 'serif', accent: '#9f1239', heading: 'plain', align: 'left', layout: 'sidebar', sidebar: 'right' }, ats: false, premium: false },
  { id: 'bold', name: 'Bold', category: 'CREATIVE', config: { font: 'sans', accent: '#111827', heading: 'bar', align: 'left', layout: 'single', band: true, nameSize: 28 }, ats: true, premium: false },
  { id: 'statement', name: 'Statement', category: 'CREATIVE', config: { font: 'sans', accent: '#4c1d95', heading: 'bar', align: 'center', layout: 'single', band: true }, ats: false, premium: false },
  { id: 'pastel', name: 'Pastel', category: 'CREATIVE', config: { font: 'sans', accent: '#7c6a9a', heading: 'rule', align: 'left', layout: 'sidebar', sidebar: 'left', soft: true }, ats: false, premium: false },
  { id: 'creative', name: 'Creative', category: 'CREATIVE', config: { font: 'sans', accent: '#db2777', heading: 'bar', align: 'left', layout: 'sidebar', sidebar: 'left' }, ats: false, premium: false },
  { id: 'half-tone', name: 'Half Tone', category: 'CREATIVE', config: { font: 'sans', accent: '#0f766e', heading: 'rule', align: 'left', layout: 'single', band: true }, ats: true, premium: false },

  // —— Specialist / markets ——
  { id: 'specialist', name: 'Specialist', category: 'SPECIALIST', config: { font: 'sans', accent: '#1e40af', heading: 'rule', align: 'left', layout: 'single', showLevels: true }, ats: true, premium: false },
  { id: 'academic', name: 'Academic', category: 'ACADEMIC', config: { font: 'serif', accent: '#111827', heading: 'plain', align: 'left', layout: 'single' }, ats: true, premium: false },
  { id: 'european', name: 'European', category: 'INTERNATIONAL', config: { font: 'sans', accent: '#7c2d12', heading: 'bar', align: 'left', layout: 'sidebar', sidebar: 'left', showLevels: true }, ats: false, premium: false },
  { id: 'international', name: 'International', category: 'INTERNATIONAL', config: { font: 'sans', accent: '#1d4ed8', heading: 'rule', align: 'left', layout: 'single' }, ats: true, premium: false },
  { id: 'entry-level', name: 'Entry Level', category: 'SPECIALIST', config: { font: 'sans', accent: '#059669', heading: 'rule', align: 'left', layout: 'single', nameSize: 23 }, ats: true, premium: false },
  { id: 'calligraphic', name: 'Calligraphic', category: 'CREATIVE', config: { font: 'serif', accent: '#78350f', heading: 'plain', align: 'center', layout: 'single', nameSize: 28 }, ats: false, premium: false },

  // —— United Nations (Inspira-style levels) ——
  { id: 'un-junior', name: 'UN Junior', category: 'UNITED NATIONS', config: { font: 'sans', accent: '#009edb', heading: 'rule', align: 'left', layout: 'single', un: true, unLevel: 'junior', nameSize: 22 }, ats: true, premium: false },
  { id: 'un-medior', name: 'UN Medior', category: 'UNITED NATIONS', config: { font: 'sans', accent: '#009edb', heading: 'rule', align: 'left', layout: 'single', un: true, unLevel: 'medior', nameSize: 22 }, ats: true, premium: false },
  { id: 'un-senior', name: 'UN Senior', category: 'UNITED NATIONS', config: { font: 'sans', accent: '#0b3d5c', heading: 'rule', align: 'left', layout: 'single', un: true, unLevel: 'senior', nameSize: 23 }, ats: true, premium: false },

  // —— Extra sidebar variants ——
  { id: 'sidebar-blue', name: 'Sidebar Blue', category: 'MODERN', config: { font: 'sans', accent: '#2563eb', heading: 'plain', align: 'left', layout: 'sidebar', sidebar: 'left', showLevels: true }, ats: false, premium: false },
  { id: 'sidebar-dark', name: 'Sidebar Dark', category: 'MODERN', config: { font: 'sans', accent: '#1f2937', heading: 'plain', align: 'left', layout: 'sidebar', sidebar: 'left', band: true, showLevels: true }, ats: false, premium: false },
  { id: 'sidebar-violet', name: 'Sidebar Violet', category: 'MODERN', config: { font: 'sans', accent: '#5b21b6', heading: 'plain', align: 'left', layout: 'sidebar', sidebar: 'left', band: true, showLevels: true }, ats: false, premium: false },
  { id: 'sidebar-copper', name: 'Sidebar Copper', category: 'MODERN', config: { font: 'sans', accent: '#b45309', heading: 'plain', align: 'left', layout: 'sidebar', sidebar: 'right', showLevels: true }, ats: false, premium: false }
];

const doc = (snap) => build(snap.cv, snap.rules, snap.tpl, { watermark: snap.watermark });
module.exports = {
  TEMPLATES,
  html: snap => renderHtml(doc(snap), snap.tpl, { mode: snap.mode }),
  pdf: snap => renderPdf(doc(snap), snap.tpl),
  docx: snap => renderDocx(doc(snap), snap.tpl)
};
