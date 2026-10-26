// Renders the neutral document model to a self-contained HTML page (preview + sample).
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

function sectionHtml(s, itemsFn) {
  return `<section class="sec"><h2>${esc(s.title)}</h2>${s.items.map(itemsFn).join('')}</section>`;
}

function renderHtml(d, tpl, opts = {}) {
  const mode = opts.mode || 'preview';
  const c = (tpl && tpl.config) || {};
  const a = c.accent || '#111827';
  const center = c.align === 'center';
  const hs = c.heading || 'rule';
  const layout = c.layout || 'single';
  const side = c.sidebar === 'right' ? 'right' : 'left';
  const soft = !!c.soft;
  const wmText = mode === 'sample' ? 'CV TOSHA SAMPLE' : 'CV TOSHA PREVIEW';
  const wmOp = mode === 'sample' ? '.16' : '.08';
  const scale = c.scale || 1;
  const font = c.font === 'serif' ? 'Georgia,"Times New Roman",serif' : 'Inter,Segoe UI,system-ui,-apple-system,sans-serif';
  const sideBg = soft ? '#f5f0f8' : (c.band ? a : '#f3f4f6');
  const sideColor = (c.band && !soft) ? '#fff' : '#111827';
  const sideMuted = (c.band && !soft) ? 'rgba(255,255,255,.82)' : '#4b5563';
  const sideH2 = (c.band && !soft) ? 'rgba(255,255,255,.95)' : a;

  const items = it => {
    if (it.t === 'para') return `<p>${esc(it.text)}</p>`;
    if (it.t === 'kv') return `<p class="kv"><b>${esc(it.label)}:</b> ${esc(it.value)}</p>`;
    if (it.t === 'bullets') return `<ul>${it.bullets.map(b => `<li>${esc(b)}</li>`).join('')}</ul>`;
    return `<div class="row"><div><b>${esc(it.title)}</b>${it.sub ? `<div class="sub">${esc(it.sub)}</div>` : ''}</div><div class="dt">${esc(it.date || '')}</div></div>${it.bullets && it.bullets.length ? `<ul>${it.bullets.map(b => `<li>${esc(b)}</li>`).join('')}</ul>` : ''}${it.note ? `<div class="note">${esc(it.note)}</div>` : ''}`;
  };

  const h2css = hs === 'rule'
    ? `border-bottom:1.5px solid currentColor;padding-bottom:3px;`
    : hs === 'bar'
      ? `background:currentColor;color:#fff;padding:4px 8px;border-radius:2px;`
      : `font-weight:700;`;

  const bandCss = c.band && layout === 'single'
    ? `.page{padding-top:0}.hd-band{background:${a};color:#fff;padding:26px 40px 20px;margin:0 -40px 10px}.hd-band .role{color:#e5e7eb}.hd-band .ct{color:#d1d5db}`
    : '';

  const sampleCss = mode === 'sample' ? 'html,body{background:#fff;margin:0;padding:0}.page{min-height:1123px;box-shadow:none;max-width:100%}' : '';

  const baseCss = `
*{box-sizing:border-box}
body{margin:0;font-family:${font};font-size:${13 * scale}px;line-height:1.45;color:#111827;background:#eef1f4}
.page{width:100%;max-width:794px;min-height:1123px;margin:0 auto;background:#fff;padding:32px 36px 40px;position:relative}
.hd{display:flex;gap:16px;justify-content:space-between;align-items:flex-start;${center ? 'text-align:center;flex-direction:column;align-items:center;' : ''}}
.hd>div{flex:1;min-width:0}
h1{margin:0;font-size:${(c.nameSize || 24) * scale}px;line-height:1.15;letter-spacing:-.01em;font-weight:700}
.role{color:${a};font-size:${14.5 * scale}px;margin-top:3px;font-weight:600}
.ct{color:#4b5563;font-size:${11.5 * scale}px;margin-top:6px;line-height:1.5}
.ph{width:78px;height:78px;object-fit:cover;border-radius:${c.photoShape === 'round' ? '50%' : '4px'};flex-shrink:0}
h2{font-size:${11.5 * scale}px;letter-spacing:.07em;text-transform:uppercase;margin:14px 0 6px;color:${a};${h2css}}
.row{display:flex;justify-content:space-between;gap:12px;margin-top:7px;align-items:baseline}
.row b{font-size:${13 * scale}px}.dt{color:#4b5563;white-space:nowrap;font-size:${11.5 * scale}px}
.sub{font-style:italic;color:#4b5563;font-size:${12 * scale}px}
.note{font-size:${11.5 * scale}px;color:#4b5563}
ul{margin:3px 0 0;padding-left:18px}li{margin:1.5px 0}p{margin:3px 0}.kv{margin:2px 0}
.sec{break-inside:avoid}
.ft{margin-top:18px;text-align:center;color:#9ca3af;font-size:10px}
.wm{position:fixed;inset:0;pointer-events:none;display:flex;align-items:center;justify-content:center;z-index:9}
.wm span{transform:rotate(-28deg);font-size:52px;font-weight:800;color:rgba(0,0,0,${wmOp});letter-spacing:.08em;white-space:nowrap}
/* sidebar layout */
.grid-cv{display:grid;grid-template-columns:${side === 'right' ? '1.55fr 0.9fr' : '0.9fr 1.55fr'};gap:0;min-height:1050px;margin:-32px -36px -40px}
.side{background:${sideBg};color:${sideColor};padding:28px 22px;font-size:${12.5 * scale}px}
.side h1{font-size:${(c.nameSize || 22) * scale}px;color:${sideColor}}
.side .role{color:${(c.band && !soft) ? '#e5e7eb' : a}}
.side .ct,.side .sub,.side .note,.side .dt{color:${sideMuted}}
.side h2{color:${sideH2};font-size:${10.5 * scale}px;margin-top:18px}
.side ul{padding-left:16px}
.main{padding:28px 28px 36px}
.main h2{color:${a}}
@media print{body{background:#fff}.page{padding:0;max-width:none;min-height:auto;box-shadow:none}.wm{display:none}.grid-cv{min-height:auto}}
${bandCss}${sampleCss}`;

  // Split sections for sidebar: contact-ish + skills/languages on side
  const SIDE_KEYS = new Set(['skills', 'languages', 'certifications', 'interests', 'references']);
  const MAIN_FIRST = ['summary', 'objective', 'experience', 'education', 'achievements', 'projects', 'publications', 'memberships'];

  let body;
  if (layout === 'sidebar') {
    const sideSecs = [];
    const mainSecs = [];
    (d.sections || []).forEach(s => {
      if (SIDE_KEYS.has(s.key)) sideSecs.push(s);
      else mainSecs.push(s);
    });
    // Prefer summary first on main
    mainSecs.sort((a, b) => {
      const ia = MAIN_FIRST.indexOf(a.key); const ib = MAIN_FIRST.indexOf(b.key);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
    const headBlock = `<div class="side-hd"><h1>${esc(d.name)}</h1>${d.title ? `<div class="role">${esc(d.title)}</div>` : ''}
      <div class="ct">${(d.contact || []).map(esc).join('<br>')}</div>
      ${d.details && d.details.length ? `<div class="ct" style="margin-top:6px">${d.details.map(esc).join('<br>')}</div>` : ''}
      ${d.photo ? `<img class="ph" alt="" src="${esc(d.photo)}" style="margin-top:12px">` : ''}</div>`;
    const sideCol = `<aside class="side">${headBlock}${sideSecs.map(s => sectionHtml(s, items)).join('')}</aside>`;
    const mainCol = `<div class="main">${mainSecs.map(s => sectionHtml(s, items)).join('')}${d.footer ? `<div class="ft">${esc(d.footer)}</div>` : ''}</div>`;
    body = `<div class="page" style="padding:0"><div class="grid-cv">${side === 'right' ? mainCol + sideCol : sideCol + mainCol}</div></div>`;
  } else {
    const hdClass = c.band ? 'hd hd-band' : 'hd';
    body = `<div class="page"><div class="${hdClass}"><div><h1>${esc(d.name)}</h1>${d.title ? `<div class="role">${esc(d.title)}</div>` : ''}
      <div class="ct">${(d.contact || []).map(esc).join(' · ')}</div>
      ${d.details && d.details.length ? `<div class="ct">${d.details.map(esc).join(' · ')}</div>` : ''}</div>
      ${d.photo ? `<img class="ph" alt="Profile photo" src="${esc(d.photo)}">` : ''}</div>
      ${(d.sections || []).map(s => sectionHtml(s, items)).join('')}
      ${d.footer ? `<div class="ft">${esc(d.footer)}</div>` : ''}</div>`;
  }

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(d.name)} CV</title><style>${baseCss}</style></head>
<body class="${mode === 'sample' ? 'sample-mode' : ''}"><div class="wm" aria-hidden="true"><span>${esc(wmText)}</span></div>${body}</body></html>`;
}
module.exports = { renderHtml };
