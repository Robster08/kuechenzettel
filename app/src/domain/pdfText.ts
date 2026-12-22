/**
 * Text aus einem PDF lesen – gerade so viel PDF, wie digitale Kassenbons brauchen (die Kaufland-App
 * erzeugt sie mit Skia, dem Druckweg von Android/Chrome). Kein allgemeiner PDF-Leser: keine
 * Verschlüsselung, keine Objekt-Streams, keine Schriften ohne ToUnicode-Tabelle. Was nicht passt,
 * ergibt leeren Text oder einen Fehler; der Aufrufer meldet dann „nicht erkannt“.
 *
 * Aufbau eines PDFs: nummerierte Objekte („12 0 obj … endobj“), manche mit gepacktem Datenstrom.
 * Der Seiteninhalt ist eine Folge von Befehlen („<1B> Tj“ = Zeichen 1B malen); welcher Buchstabe
 * das ist, steht in der ToUnicode-Tabelle der Schrift.
 */
import { Unzlib } from 'fflate';

/** Echte Bons haben unter 200 KB; die Grenzen schützen vor kaputten oder präparierten Dateien. */
export const MAX_PDF_BYTES = 2_000_000;
/** Entpackt über alle Datenströme zusammen – derselbe Strom kann beliebig oft verwiesen sein. */
const MAX_UNPACKED_BYTES = 8_000_000;
const MAX_OBJECTS = 2000;
const MAX_DICT = 20_000;
const MAX_CMAP_ENTRIES = 100_000;
const MAX_LINE = 200;
const MAX_PAGES = 20;
const MAX_GLYPHS = 200_000;

type PdfObject = { dict: string; stream: Uint8Array | null };
/** Wie viel noch entpackt werden darf. */
type Budget = { left: number };
type Matrix = [number, number, number, number, number, number];
type Font = { codeLength: number; map: Map<number, string> };
type Glyphs = { x: number; y: number; size: number; text: string };

/** Textzeilen des PDFs von oben nach unten, Leerraum zusammengefasst. */
export function pdfTextLines(bytes: Uint8Array): string[] {
  if (bytes.length > MAX_PDF_BYTES) throw new Error('PDF zu groß');
  const raw = latin1(bytes);
  if (!raw.startsWith('%PDF-')) throw new Error('Kein PDF');
  if (raw.includes('/Encrypt')) throw new Error('PDF ist verschlüsselt');
  const objects = readObjects(raw, bytes);
  const budget: Budget = { left: MAX_UNPACKED_BYTES };
  return pagesOf(objects)
    .slice(0, MAX_PAGES)
    .flatMap((page) => toLines(pageGlyphs(page, objects, budget)));
}

/** Ein Byte je Zeichen, damit Positionen im Text denen in den Bytes entsprechen. */
function latin1(bytes: Uint8Array): string {
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += 8192) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + 8192)));
  }
  return parts.join('');
}

function readObjects(raw: string, bytes: Uint8Array): Map<number, PdfObject> {
  const objects = new Map<number, PdfObject>();
  const start = /(?:^|[\r\n\s])(\d+)\s+\d+\s+obj\b/g;
  for (let m = start.exec(raw); m; m = start.exec(raw)) {
    if (objects.size >= MAX_OBJECTS) throw new Error('PDF zu groß');
    const from = start.lastIndex;
    const end = raw.indexOf('endobj', from);
    if (end < 0) break;
    const body = raw.slice(from, end);
    const streamOffset = body.indexOf('stream');
    if (streamOffset < 0) {
      objects.set(Number(m[1]), { dict: body.slice(0, MAX_DICT), stream: null });
      start.lastIndex = end;
      continue;
    }
    const streamAt = from + streamOffset;
    const dataStart = streamAt + (raw.startsWith('\r\n', streamAt + 6) ? 8 : 7);
    const dataEnd = raw.indexOf('endstream', dataStart);
    if (dataEnd < 0) break;
    objects.set(Number(m[1]), {
      dict: body.slice(0, Math.min(streamOffset, MAX_DICT)),
      stream: bytes.subarray(dataStart, dataEnd),
    });
    start.lastIndex = dataEnd;
  }
  return objects;
}

/** Datenstrom entpacken; bricht ab, sobald mehr herauskommt als erlaubt. */
function streamText(object: PdfObject | undefined, budget: Budget): string {
  if (!object?.stream) return '';
  const spend = (bytes: number) => {
    budget.left -= bytes;
    if (budget.left < 0) throw new Error('PDF-Inhalt zu groß');
  };
  if (!object.dict.includes('/FlateDecode')) {
    spend(object.stream.length);
    return latin1(object.stream);
  }
  const chunks: string[] = [];
  const unzip = new Unzlib((chunk) => {
    spend(chunk.length);
    chunks.push(latin1(chunk));
  });
  // In kleinen Stücken, damit die Grenze greift, bevor alles entpackt im Speicher liegt.
  for (let i = 0; i < object.stream.length; i += 4096) {
    unzip.push(object.stream.subarray(i, i + 4096), i + 4096 >= object.stream.length);
  }
  return chunks.join('');
}

/** Seiten in Lesereihenfolge (Seitenbaum über /Kids). */
function pagesOf(objects: Map<number, PdfObject>): PdfObject[] {
  const pages: PdfObject[] = [];
  const seen = new Set<number>();
  function visit(id: number) {
    const object = objects.get(id);
    if (!object || seen.has(id)) return;
    seen.add(id);
    if (/\/Type\s*\/Page\b/.test(object.dict)) pages.push(object);
    else refsOf(object.dict, 'Kids').forEach(visit);
  }
  for (const object of objects.values()) {
    if (/\/Type\s*\/Catalog\b/.test(object.dict)) refsOf(object.dict, 'Pages').forEach(visit);
  }
  return pages;
}

/** Verweise eines Eintrags: „/Contents 12 0 R“ oder „/Kids [2 0 R 5 0 R]“. */
function refsOf(dict: string, key: string): number[] {
  const m = new RegExp(`/${key}\\s*(\\[[^\\]]*\\]|\\d+\\s+\\d+\\s+R)`).exec(dict);
  return m ? [...m[1].matchAll(/(\d+)\s+\d+\s+R/g)].map((r) => Number(r[1])) : [];
}

function fontsOf(
  page: PdfObject,
  objects: Map<number, PdfObject>,
  budget: Budget,
): Map<string, Font> {
  const [resourcesRef] = refsOf(page.dict, 'Resources');
  const resources = objects.get(resourcesRef)?.dict ?? page.dict;
  const [fontRef] = refsOf(resources, 'Font');
  const list = objects.get(fontRef)?.dict ?? /\/Font\s*<<([^>]*)>>/.exec(resources)?.[1] ?? '';
  const fonts = new Map<string, Font>();
  for (const m of list.matchAll(/\/([^\s/<>[\]()]+)\s+(\d+)\s+\d+\s+R/g)) {
    const [cmapRef] = refsOf(objects.get(Number(m[2]))?.dict ?? '', 'ToUnicode');
    if (cmapRef !== undefined) fonts.set(m[1], parseCMap(streamText(objects.get(cmapRef), budget)));
  }
  return fonts;
}

/** Abschnitte „begin<name> … end<name>“; ein fehlendes Ende beendet die Suche. */
function sections(cmap: string, name: string): string[] {
  const found: string[] = [];
  let at = cmap.indexOf(`begin${name}`);
  while (at >= 0) {
    const from = at + name.length + 5;
    const end = cmap.indexOf(`end${name}`, from);
    if (end < 0) break;
    found.push(cmap.slice(from, end));
    at = cmap.indexOf(`begin${name}`, end);
  }
  return found;
}

/** ToUnicode-Tabelle: einzelne Zeichen (bfchar) und Bereiche (bfrange). */
function parseCMap(cmap: string): Font {
  const map = new Map<number, string>();
  const add = (code: number, text: string) => {
    if (map.size >= MAX_CMAP_ENTRIES) throw new Error('PDF-Inhalt zu groß');
    map.set(code, text);
  };
  const space = /begincodespacerange\s*<([0-9A-Fa-f]{1,8})>/.exec(cmap);
  for (const block of sections(cmap, 'bfchar')) {
    for (const m of block.matchAll(/<([0-9A-Fa-f]{1,8})>\s*<([0-9A-Fa-f]{1,32})>/g)) {
      add(parseInt(m[1], 16), utf16(m[2]));
    }
  }
  // Höchstens acht Stellen: darüber hinaus zählt `code++` nicht mehr genau und liefe endlos.
  const range = /<([0-9A-Fa-f]{1,8})>\s*<([0-9A-Fa-f]{1,8})>\s*<([0-9A-Fa-f]{1,32})>/g;
  for (const block of sections(cmap, 'bfrange')) {
    for (const m of block.matchAll(range)) {
      const from = parseInt(m[1], 16);
      const to = Math.min(parseInt(m[2], 16), from + 0xffff);
      const base = parseInt(m[3].slice(-4), 16);
      for (let code = from; code <= to; code++) {
        add(code, String.fromCharCode(base + code - from));
      }
    }
  }
  return { codeLength: space ? Math.max(1, space[1].length / 2) : 1, map };
}

function utf16(hex: string): string {
  let text = '';
  for (let i = 0; i + 4 <= hex.length; i += 4) {
    text += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16));
  }
  return text;
}

/** Zeichenkette aus dem Seiteninhalt („<1B2C>“ oder „(abc)“) in Codes zerlegen. */
function decode(token: string, font: Font): string {
  let data = '';
  if (token.startsWith('<')) {
    const hex = token.slice(1, -1).replace(/\s/g, '');
    for (let i = 0; i < hex.length; i += 2) {
      data += String.fromCharCode(parseInt(hex.slice(i, i + 2).padEnd(2, '0'), 16));
    }
  } else {
    const escapes: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' };
    data = token
      .slice(1, -1)
      .replace(/\\([0-7]{1,3}|[\s\S])/g, (_, e: string) =>
        /^[0-7]/.test(e) ? String.fromCharCode(parseInt(e, 8) & 255) : (escapes[e] ?? e),
      );
  }
  let text = '';
  for (let i = 0; i + font.codeLength <= data.length; i += font.codeLength) {
    let code = 0;
    for (let k = 0; k < font.codeLength; k++) code = code * 256 + data.charCodeAt(i + k);
    text += font.map.get(code) ?? '';
  }
  return text;
}

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

/** a zuerst, dann b (Schreibweise der PDF-Spezifikation: a × b). */
function multiply(a: Matrix, b: Matrix): Matrix {
  return [
    a[0] * b[0] + a[1] * b[2],
    a[0] * b[1] + a[1] * b[3],
    a[2] * b[0] + a[3] * b[2],
    a[2] * b[1] + a[3] * b[3],
    a[4] * b[0] + a[5] * b[2] + b[4],
    a[4] * b[1] + a[5] * b[3] + b[5],
  ];
}

const TOKEN =
  /<<|>>|<[0-9A-Fa-f\s]*>|\((?:[^()\\]|\\[\s\S]|\((?:[^()\\]|\\[\s\S])*\))*\)|\[|\]|\/[^\s/<>[\]()]*|[^\s/<>[\]()]+/g;

/** Führt die Textbefehle der Seite aus und merkt sich je Zeichenkette ihre Position. */
function pageGlyphs(page: PdfObject, objects: Map<number, PdfObject>, budget: Budget): Glyphs[] {
  const fonts = fontsOf(page, objects, budget);
  const content = refsOf(page.dict, 'Contents')
    .map((ref) => streamText(objects.get(ref), budget))
    .join('\n');
  const glyphs: Glyphs[] = [];
  const saved: Matrix[] = [];
  let ctm = IDENTITY;
  let line = IDENTITY;
  let leading = 0;
  let size = 0;
  let font: Font | undefined;
  let args: string[] = [];

  const num = (fromEnd: number) => Number(args[args.length - fromEnd]) || 0;
  const matrix = (): Matrix => [num(6), num(5), num(4), num(3), num(2), num(1)];
  const move = (x: number, y: number) => {
    line = multiply([1, 0, 0, 1, x, y], line);
  };
  const show = () => {
    if (!font) return;
    const f = font;
    const text = args
      .filter((a) => a.startsWith('<') || a.startsWith('('))
      .map((a) => decode(a, f))
      .join('');
    if (!text) return;
    if (glyphs.length >= MAX_GLYPHS) throw new Error('PDF-Inhalt zu groß');
    const at = multiply(line, ctm);
    glyphs.push({ x: at[4], y: at[5], size: size * Math.hypot(at[0], at[1]), text });
  };

  for (const [token] of content.matchAll(TOKEN)) {
    if (!/^[A-Za-z'"]/.test(token)) {
      args.push(token);
      continue;
    }
    switch (token) {
      case 'q':
        saved.push(ctm);
        break;
      case 'Q':
        ctm = saved.pop() ?? ctm;
        break;
      case 'cm':
        ctm = multiply(matrix(), ctm);
        break;
      case 'BT':
        line = IDENTITY;
        break;
      case 'Tf':
        font = fonts.get((args[args.length - 2] ?? '').slice(1));
        size = num(1);
        break;
      case 'Tm':
        line = matrix();
        break;
      case 'TL':
        leading = num(1);
        break;
      case 'TD':
        leading = -num(1);
        move(num(2), num(1));
        break;
      case 'Td':
        move(num(2), num(1));
        break;
      case 'T*':
        move(0, -leading);
        break;
      case "'":
      case '"':
        move(0, -leading);
        show();
        break;
      case 'Tj':
      case 'TJ':
        show();
        break;
    }
    args = [];
  }
  return glyphs;
}

/** Zeichen gleicher Höhe zu Zeilen zusammensetzen; große Lücken werden ein Leerzeichen. */
function toLines(glyphs: Glyphs[]): string[] {
  const rows: Glyphs[][] = [];
  for (const g of [...glyphs].sort((a, b) => b.y - a.y)) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(row[0].y - g.y) <= Math.max(1, g.size * 0.3)) row.push(g);
    else rows.push([g]);
  }
  return rows
    .map((row) => {
      let text = '';
      let end: number | null = null;
      for (const g of row.sort((a, b) => a.x - b.x)) {
        if (end !== null && g.x - end > g.size * 0.8) text += ' ';
        text += g.text;
        // Ohne Schriftbreiten geschätzt: ein Zeichen ≈ 0,6 × Schriftgröße (wie bei Bon-Schriften).
        end = g.x + g.text.length * g.size * 0.6;
      }
      return text.replace(/\s+/g, ' ').trim().slice(0, MAX_LINE);
    })
    .filter(Boolean);
}
