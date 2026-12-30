import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const IMG_DIR = path.join(ROOT, 'src', 'assets', 'images');
const OUT_FILE = path.join(ROOT, 'public', 'ShadowGrid_Prototype_Deck.pdf');

// 16:9 widescreen slide in PDF points (960 x 540 pt)
const W = 960;
const H = 540;

const SCREENS = [
  {
    key: 'Img1',
    file: 'screen_mode_select_1798609292784.jpg',
    step: '01',
    title: 'Mode Select & Setup',
    caption:
      'Choose a sector (01-03), switch between Smart and Simple guards, set Difficulty, toggle touch controls, and enter an optional Tester ID (P1-P10).',
    flows: 'Flows to:  [Enter Sector] -> 02 Gameplay   |   [Touch & Buttons] -> 04 Mobile   |   [Play-Test Log] -> 06 Evidence',
  },
  {
    key: 'Img2',
    file: 'screen_gameplay_1798609292353.jpg',
    step: '02',
    title: 'Active 2D Stealth Gameplay',
    caption:
      'Top-down concrete facility featuring 4 patrol guards with wall-blocked vision cones, live state labels, intel cases, hiding bays, and extraction airlock.',
    flows: 'Flows to:  [Key H / Heat] -> 03 Heatmap   |   [Pad] -> 04 Mobile   |   [Exit Airlock] -> 05 Summary',
  },
  {
    key: 'Img3',
    file: 'screen_heatmap_alert_v2_1798609315500.jpg',
    step: '03',
    title: 'Suspicion Heatmap & Radio Alert',
    caption:
      'After breaking line of sight, BFS spreads probability from the last observed cell across reachable hallways. Guards coordinate search wings without cheating.',
    flows: 'Flows to:  [Key H / Heat] -> 02 Gameplay   |   [Last Seen Marker] -> 06 Evidence   |   [Header] -> 01 Setup',
  },
  {
    key: 'Img4',
    file: 'screen_mobile_landscape_1798609293804.jpg',
    step: '04',
    title: 'Mobile Landscape Controls',
    caption:
      'Responsive Android & iOS layout: left analog joystick rail (with D-Pad option) and right 2x3 action buttons maximizing playable map visibility.',
    flows: 'Flows to:  [Heat Button] -> 03 Heatmap   |   [Hide Button] -> 05 Summary   |   [Modes] -> 01 Setup',
  },
  {
    key: 'Img5',
    file: 'screen_round_summary_1798609295649.jpg',
    step: '05',
    title: 'End-of-Round Summary',
    caption:
      'Displays extraction outcome, rank (S-C), stealth score, intel collected, clear time, and comparison metrics recorded silently for play-test analysis.',
    flows: 'Flows to:  [Play Again / Next Sector] -> 02 Gameplay   |   [Change Mode] -> 01 Setup   |   [Log Strip] -> 06 Evidence',
  },
  {
    key: 'Img6',
    file: 'screen_logs_proof_v2_1798609315575.jpg',
    step: '06',
    title: 'Play-Test Log & Heatmap Evidence',
    caption:
      'Dashboard preview comparing Smart vs Simple guards, 3 Accurate + 1 Misdirected heatmap cases, and 10-classmate progress (sample numbers shown in mockup).',
    flows: 'Flows to:  [Heatmap Cases] -> 03 Live Heatmap   |   [Header] -> 01 Setup',
  },
];

const PALETTE = [
  { name: 'Base Surface', hex: '#131517', note: 'Facility background' },
  { name: 'Panel / Card', hex: '#191C1F', note: 'Modals & cards' },
  { name: 'Hairline Border', hex: '#2A2E33', note: '1px dividers' },
  { name: 'Primary Text', hex: '#EAE6DF', note: 'Headings & data' },
  { name: 'Action Sage', hex: '#4A7C5E', note: 'Primary CTAs' },
  { name: 'Smart Slate', hex: '#6D9AA8', note: 'Radio & sweeps' },
  { name: 'Intel Brass', hex: '#C9A45A', note: 'Intel & peak' },
  { name: 'Alert Terracotta', hex: '#B85A52', note: 'Chase & alert' },
];

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return `${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)}`;
}

function pdfEscape(str) {
  return str.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function rectFill(x, y, w, h, hex) {
  return `${hexToRgb(hex)} rg ${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f\n`;
}

function rectStroke(x, y, w, h, hex, lw = 1) {
  return `${hexToRgb(hex)} RG ${lw.toFixed(2)} w ${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re S\n`;
}

function line(x1, y1, x2, y2, hex, lw = 1) {
  return `${hexToRgb(hex)} RG ${lw.toFixed(2)} w ${x1.toFixed(1)} ${y1.toFixed(1)} m ${x2.toFixed(1)} ${y2.toFixed(1)} l S\n`;
}

function text(str, x, y, size, fontKey, hex) {
  return `BT ${hexToRgb(hex)} rg /${fontKey} ${size} Tf 1 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)} Tm (${pdfEscape(str)}) Tj ET\n`;
}

function wrapText(str, maxChars) {
  const words = str.split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if (!cur) {
      cur = w;
    } else if (cur.length + 1 + w.length <= maxChars) {
      cur += ' ' + w;
    } else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function drawImage(key, x, y, w, h) {
  return `q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm /${key} Do Q\n`;
}

function readJpegInfo(filePath) {
  const buf = fs.readFileSync(filePath);
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) {
      i++;
      continue;
    }
    const marker = buf[i + 1];
    if (marker >= 0xc0 && marker <= 0xc3) {
      const height = buf.readUInt16BE(i + 5);
      const width = buf.readUInt16BE(i + 7);
      return { buf, width, height };
    }
    const len = buf.readUInt16BE(i + 2);
    i += 2 + len;
  }
  throw new Error(`Could not read JPEG dimensions for ${filePath}`);
}

// Build PDF objects
const objects = [];
function addObject(content) {
  objects.push(content);
  return objects.length; // 1-based object number
}

// Fonts (1, 2, 3)
const fontRegular = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
const fontBold = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
const fontMono = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>');

// Images
const imageObjIds = {};
for (const scr of SCREENS) {
  const info = readJpegInfo(path.join(IMG_DIR, scr.file));
  scr.aspect = info.width / info.height;
  const header = Buffer.from(
    `<< /Type /XObject /Subtype /Image /Width ${info.width} /Height ${info.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${info.buf.length} >>\nstream\n`,
    'ascii'
  );
  const footer = Buffer.from('\nendstream', 'ascii');
  imageObjIds[scr.key] = addObject(Buffer.concat([header, info.buf, footer]));
}

function makePageContentStream(cmd) {
  const buf = Buffer.from(cmd, 'latin1');
  const header = Buffer.from(`<< /Length ${buf.length} >>\nstream\n`, 'ascii');
  const footer = Buffer.from('\nendstream', 'ascii');
  return addObject(Buffer.concat([header, buf, footer]));
}

const pageStreams = [];
const totalPages = 8;

// ---------- PAGE 1: COVER & OVERVIEW ----------
{
  let s = '';
  s += rectFill(0, 0, W, H, '#131517');
  // Subtle top accent bar
  s += rectFill(0, H - 5, W, 5, '#4A7C5E');

  // Left column metadata
  s += rectFill(44, H - 88, 128, 22, '#1E2A22');
  s += rectStroke(44, H - 88, 128, 22, '#6A9E7E', 0.8);
  s += text('DESIGN PROTOTYPE', 55, H - 81, 8.5, 'F3', '#8BC49E');

  s += text('ShadowGrid', 44, H - 142, 42, 'F2', '#EAE6DF');
  s += text('Stealth Guard Search AI', 44, H - 170, 18, 'F2', '#C9A45A');

  const introLines = wrapText(
    '6-screen interactive design deck showing every main user step: sector setup, live 2D stealth gameplay with wall-occluded vision cones, BFS suspicion heatmap & radio alerts, mobile landscape controls, round summary, and play-test evidence.',
    44
  );
  introLines.forEach((ln, idx) => {
    s += text(ln, 44, H - 208 - idx * 17, 11.5, 'F1', '#C8C4BC');
  });

  // Project meta card
  s += rectFill(44, 112, 326, 108, '#191C1F');
  s += rectStroke(44, 112, 326, 108, '#2A2E33', 1);
  s += line(44, 186, 370, 186, '#2A2E33', 0.8);
  s += text('PROJECT BRIEF SUMMARY', 58, 198, 8.5, 'F3', '#9B9992');
  s += text('Domain:   Game AI & Search Algorithms', 58, 166, 10, 'F1', '#EAE6DF');
  s += text('Mentor:   Hanish Patil', 58, 148, 10, 'F1', '#EAE6DF');
  s += text('Timeline: 15 Dec 2026 - 31 Mar 2027', 58, 130, 10, 'F1', '#EAE6DF');

  // Right side 2x3 thumbnail preview grid
  s += text('ALL 6 PROTOTYPE SCREENS', 402, H - 72, 8.5, 'F3', '#9B9992');
  const gx0 = 402;
  const gyTop = H - 88;
  const gridTw = 232;
  const gridTh = 122;
  const rowGap = 20;
  for (let i = 0; i < 6; i++) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = gx0 + col * (gridTw + 18);
    const y = gyTop - (row + 1) * gridTh - row * rowGap;
    s += rectFill(x - 2, y - 16, gridTw + 4, gridTh + 18, '#191C1F');
    s += rectStroke(x - 2, y - 16, gridTw + 4, gridTh + 18, '#2A2E33', 0.8);
    s += drawImage(SCREENS[i].key, x, y, gridTw, gridTh);
    s += text(`${SCREENS[i].step}  ${SCREENS[i].title}`, x + 4, y - 11.5, 7.5, 'F1', '#EAE6DF');
  }

  // Footer
  s += line(44, 44, W - 44, 44, '#2A2E33', 0.8);
  s += text('ShadowGrid  |  Figma & College Submission Screenshot Deck  |  16:9 Widescreen', 44, 26, 8.5, 'F1', '#8E8C86');
  s += text(`Page 1 / ${totalPages}`, W - 98, 26, 8.5, 'F3', '#9B9992');

  pageStreams.push(makePageContentStream(s));
}

// ---------- PAGES 2-7: INDIVIDUAL SCREENS ----------
for (let i = 0; i < SCREENS.length; i++) {
  const scr = SCREENS[i];
  const pageNum = i + 2;
  let s = '';
  s += rectFill(0, 0, W, H, '#131517');
  s += rectFill(0, H - 4, W, 4, '#4A7C5E');

  // Header strip
  s += rectFill(40, H - 56, 86, 20, '#1E2A22');
  s += rectStroke(40, H - 56, 86, 20, '#6A9E7E', 0.8);
  s += text(`SCREEN ${scr.step} / 06`, 49, H - 49, 8.2, 'F3', '#8BC49E');
  s += text(scr.title, 138, H - 51, 18, 'F2', '#EAE6DF');
  s += text('ShadowGrid Prototype', W - 156, H - 49, 9, 'F1', '#8E8C86');
  s += line(40, H - 66, W - 40, H - 66, '#2A2E33', 0.8);

  // Full framed screenshot (fit max 712x398 centered horizontally)
  const maxImgW = 720;
  const maxImgH = 382;
  let iw = maxImgW;
  let ih = iw / scr.aspect;
  if (ih > maxImgH) {
    ih = maxImgH;
    iw = ih * scr.aspect;
  }
  const ix = (W - iw) / 2;
  const iy = 86 + (maxImgH - ih) / 2;

  s += rectFill(ix - 3, iy - 3, iw + 6, ih + 6, '#0B0C0E');
  s += rectStroke(ix - 3, iy - 3, iw + 6, ih + 6, '#2A2E33', 1);
  s += drawImage(scr.key, ix, iy, iw, ih);

  // Bottom caption panel
  s += rectFill(40, 32, W - 80, 46, '#191C1F');
  s += rectStroke(40, 32, W - 80, 46, '#2A2E33', 0.8);
  const capLines = wrapText(scr.caption, 128);
  if (capLines.length <= 1) {
    s += text(scr.caption, 52, 60, 8.8, 'F1', '#EAE6DF');
    s += text(scr.flows, 52, 42, 7.8, 'F3', '#6D9AA8');
  } else {
    capLines.slice(0, 2).forEach((cl, li) => {
      s += text(cl, 52, 62 - li * 11, 8.6, 'F1', '#EAE6DF');
    });
    s += text(scr.flows, 52, 38, 7.5, 'F3', '#6D9AA8');
  }

  // Page number subtle bottom-right inside footer area
  s += text(`Page ${pageNum} / ${totalPages}`, W - 98, 12, 8, 'F3', '#8E8C86');
  s += text('Drag any page into Figma to build frames or present directly as a PDF deck.', 40, 12, 7.5, 'F1', '#8E8C86');

  pageStreams.push(makePageContentStream(s));
}

// ---------- PAGE 8: DESIGN SYSTEM & USER FLOW ----------
{
  let s = '';
  s += rectFill(0, 0, W, H, '#131517');
  s += rectFill(0, H - 4, W, 4, '#4A7C5E');

  s += text('Visual Design System & User Flow', 44, H - 56, 22, 'F2', '#EAE6DF');
  s += text('Charcoal-concrete tactical palette, typography tokens, and clickable screen flow for Figma handoff.', 44, H - 76, 10.5, 'F1', '#9B9992');
  s += line(44, H - 90, W - 44, H - 90, '#2A2E33', 0.8);

  // Palette swatches (4 columns x 2 rows)
  s += text('COLOR TOKENS', 44, H - 114, 9, 'F3', '#C9A45A');
  const swW = 204;
  const swH = 54;
  const swGapX = 18;
  const swGapY = 14;
  PALETTE.forEach((tk, idx) => {
    const col = idx % 4;
    const row = Math.floor(idx / 4);
    const x = 44 + col * (swW + swGapX);
    const y = H - 128 - (row + 1) * swH - row * swGapY;
    s += rectFill(x, y, swW, swH, '#191C1F');
    s += rectStroke(x, y, swW, swH, '#2A2E33', 0.9);
    s += rectFill(x + 10, y + 10, 34, 34, tk.hex);
    s += rectStroke(x + 10, y + 10, 34, 34, '#3A4047', 0.6);
    s += text(tk.name, x + 54, y + 34, 10, 'F2', '#EAE6DF');
    s += text(tk.hex, x + 54, y + 20, 8.8, 'F3', '#C9A45A');
    s += text(tk.note, x + 54, y + 9, 7.6, 'F1', '#9B9992');
  });

  // Typography card
  s += text('TYPOGRAPHY', 44, 266, 9, 'F3', '#C9A45A');
  s += rectFill(44, 198, W - 88, 56, '#191C1F');
  s += rectStroke(44, 198, W - 88, 56, '#2A2E33', 0.9);
  s += text('Chakra Petch  (Display)', 62, 232, 11.5, 'F2', '#EAE6DF');
  s += text('Headers, sector titles & screen names', 62, 214, 8.5, 'F1', '#9B9992');
  s += line(330, 208, 330, 244, '#2A2E33', 0.8);
  s += text('Barlow  (UI Body)', 352, 232, 11.5, 'F2', '#EAE6DF');
  s += text('Buttons, labels & concise descriptions', 352, 214, 8.5, 'F1', '#9B9992');
  s += line(618, 208, 618, 244, '#2A2E33', 0.8);
  s += text('IBM Plex Mono  (Metrics)', 640, 232, 11.5, 'F3', '#EAE6DF');
  s += text('Scores, heatmap values & grid tags', 640, 214, 8.5, 'F1', '#9B9992');

  // User Flow Diagram
  s += text('END-TO-END USER FLOW (6 SCREENS)', 44, 174, 9, 'F3', '#C9A45A');
  const flowNodes = [
    { step: '01', label: 'Mode Select' },
    { step: '02', label: 'Gameplay' },
    { step: '03', label: 'Heatmap (H)' },
    { step: '04', label: 'Mobile Pad' },
    { step: '05', label: 'Summary' },
    { step: '06', label: 'Play-Test Log' },
  ];
  const nodeW = 128;
  const nodeH = 44;
  const nodeGap = 20;
  flowNodes.forEach((n, idx) => {
    const x = 44 + idx * (nodeW + nodeGap);
    const y = 114;
    s += rectFill(x, y, nodeW, nodeH, '#191C1F');
    s += rectStroke(x, y, nodeW, nodeH, idx === 2 ? '#6D9AA8' : '#6A9E7E', 1);
    s += text(`SCREEN ${n.step}`, x + 12, y + 27, 7.5, 'F3', '#8BC49E');
    s += text(n.label, x + 12, y + 12, 10, 'F2', '#EAE6DF');
    if (idx < flowNodes.length - 1) {
      const ax1 = x + nodeW + 2;
      const ax2 = x + nodeW + nodeGap - 2;
      const ay = y + nodeH / 2;
      s += line(ax1, ay, ax2, ay, '#9B9992', 1.2);
      s += line(ax2 - 4, ay + 3.5, ax2, ay, '#9B9992', 1.2);
      s += line(ax2 - 4, ay - 3.5, ax2, ay, '#9B9992', 1.2);
    }
  });

  // Quick Figma upload instructions
  s += rectFill(44, 58, W - 88, 36, '#1E2A22');
  s += rectStroke(44, 58, W - 88, 36, '#4A7C5E', 0.8);
  s += text(
    'HOW TO SHARE ON FIGMA:   1) Import this PDF into a new Figma Design file   2) Connect screen hotspots in Prototype mode   3) Click Share -> Anyone with the link -> Can view',
    58,
    72,
    8.4,
    'F1',
    '#CDE0D3'
  );

  // Footer
  s += line(44, 40, W - 44, 40, '#2A2E33', 0.8);
  s += text('ShadowGrid  |  Stealth Guard Search AI  |  Zero-cheat guard reasoning & directional 3D audio', 44, 22, 8.2, 'F1', '#8E8C86');
  s += text(`Page ${totalPages} / ${totalPages}`, W - 98, 22, 8.5, 'F3', '#9B9992');

  pageStreams.push(makePageContentStream(s));
}

// Pages tree placeholder ID
const pagesObjId = objects.length + 1;
addObject(''); // placeholder for /Pages

const pageObjIds = [];
const xobjEntries = Object.entries(imageObjIds)
  .map(([k, id]) => `/${k} ${id} 0 R`)
  .join(' ');

for (const streamId of pageStreams) {
  const id = addObject(
    `<< /Type /Page /Parent ${pagesObjId} 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 ${fontRegular} 0 R /F2 ${fontBold} 0 R /F3 ${fontMono} 0 R >> /XObject << ${xobjEntries} >> >> /Contents ${streamId} 0 R >>`
  );
  pageObjIds.push(id);
}

// Fill /Pages object
objects[pagesObjId - 1] = `<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageObjIds.length} >>`;

// Info + Catalog
const infoObjId = addObject(
  `<< /Title (ShadowGrid - Design Prototype Deck) /Subject (Stealth Guard Search AI - 6 Screen Prototype) /Producer (ShadowGrid PDF Builder) >>`
);
const catalogObjId = addObject(`<< /Type /Catalog /Pages ${pagesObjId} 0 R >>`);

// Assemble binary PDF with accurate xref table
const chunks = [Buffer.from('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n', 'binary')];
let offset = chunks[0].length;
const xrefOffsets = [0];

for (let i = 0; i < objects.length; i++) {
  xrefOffsets.push(offset);
  const objHeader = Buffer.from(`${i + 1} 0 obj\n`, 'ascii');
  const body = Buffer.isBuffer(objects[i]) ? objects[i] : Buffer.from(objects[i], 'ascii');
  const objFooter = Buffer.from('\nendobj\n', 'ascii');
  chunks.push(objHeader, body, objFooter);
  offset += objHeader.length + body.length + objFooter.length;
}

const xrefStart = offset;
let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
for (let i = 1; i < xrefOffsets.length; i++) {
  xref += `${String(xrefOffsets[i]).padStart(10, '0')} 00000 n \n`;
}
const trailer = `trailer\n<< /Size ${objects.length + 1} /Root ${catalogObjId} 0 R /Info ${infoObjId} 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
chunks.push(Buffer.from(xref + trailer, 'ascii'));

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
const finalPdf = Buffer.concat(chunks);
fs.writeFileSync(OUT_FILE, finalPdf);
console.log(`Generated ${OUT_FILE} (${finalPdf.length} bytes, ${pageObjIds.length} pages)`);
