// Report files, made in the browser from the table the server gave. The server writes the export to the audit log first.
import { h } from './ui.js';

/** A spreadsheet runs a cell that starts with one of these as a formula, so text like that gets a leading apostrophe. */
const calm = (v) => (typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v);
export function csv({ columns, rows }) {
  const cell = (v) => { const t = String(calm(v) ?? ''); return /[",\r\n]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t; };
  // The mark at the start makes Excel read the file as UTF-8, so names in any script stay readable.
  return '\uFEFF' + [columns, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = TABLE[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
/** A plain, uncompressed ZIP, which is all an XLSX file needs around its parts. */
function zip(files) {
  const enc = new TextEncoder(), parts = [], list = [];
  let at = 0;
  for (const [name, text] of files) {
    const n = enc.encode(name), d = enc.encode(text), head = new DataView(new ArrayBuffer(30)), dir = new DataView(new ArrayBuffer(46)), sum = crc(d);
    head.setUint32(0, 0x04034b50, true); head.setUint16(4, 20, true); head.setUint16(6, 0x800, true); head.setUint16(12, 0x21, true); head.setUint32(14, sum, true); head.setUint32(18, d.length, true); head.setUint32(22, d.length, true); head.setUint16(26, n.length, true);
    dir.setUint32(0, 0x02014b50, true); dir.setUint16(4, 20, true); dir.setUint16(6, 20, true); dir.setUint16(8, 0x800, true); dir.setUint16(14, 0x21, true); dir.setUint32(16, sum, true); dir.setUint32(20, d.length, true); dir.setUint32(24, d.length, true); dir.setUint16(28, n.length, true); dir.setUint32(42, at, true);
    parts.push(new Uint8Array(head.buffer), n, d); list.push(new Uint8Array(dir.buffer), n); at += 30 + n.length + d.length;
  }
  const end = new DataView(new ArrayBuffer(22)), size = list.reduce((a, x) => a + x.length, 0);
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, at, true);
  return new Blob([...parts, ...list, new Uint8Array(end.buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
const xml = (v) => String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
export function xlsx({ columns, rows }) {
  // Text cells are stored as text, so nothing in them can run as a formula.
  const cell = (v, bold) => (v == null ? '<c/>' : typeof v === 'number' ? `<c><v>${v}</v></c>` : `<c t="inlineStr"${bold ? ' s="1"' : ''}><is><t xml:space="preserve">${xml(v)}</t></is></c>`);
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', pkg = 'http://schemas.openxmlformats.org/package/2006', type = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  return zip([
    ['[Content_Types].xml', `${head}<Types xmlns="${pkg}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${type}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${type}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${type}.styles+xml"/></Types>`],
    ['_rels/.rels', `${head}<Relationships xmlns="${pkg}/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${head}<workbook xmlns="${main}" xmlns:r="${rel}"><sheets><sheet name="Report" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${head}<Relationships xmlns="${pkg}/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `${head}<styleSheet xmlns="${main}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf fontId="0" xfId="0"/><xf fontId="1" xfId="0" applyFont="1"/></cellXfs></styleSheet>`],
    ['xl/worksheets/sheet1.xml', `${head}<worksheet xmlns="${main}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.min(50, Math.max(12, String(c).length + 3))}" customWidth="1"/>`).join('')}</cols><sheetData>${[columns, ...rows].map((r, i) => `<row>${r.map((v) => cell(v, !i)).join('')}</row>`).join('')}</sheetData></worksheet>`],
  ]);
}
export function download(name, blob) {
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
/** Opens the browser's print window with only the report in it, where "Save as PDF" makes the file. */
export function print(title, sub, { columns, rows, note }) {
  const page = h('div', { class: 'print-only' }, h('h1', {}, title), h('p', {}, sub, note ? ` ${note}` : ''), h('table', {}, h('thead', {}, h('tr', {}, columns.map((c) => h('th', {}, c)))), h('tbody', {}, rows.map((r) => h('tr', {}, r.map((v) => h('td', {}, v ?? '')))))));
  document.body.append(page); document.body.classList.add('printing');
  const was = document.title; document.title = title;
  window.addEventListener('afterprint', () => { page.remove(); document.body.classList.remove('printing'); document.title = was; }, { once: true });
  window.print();
}
