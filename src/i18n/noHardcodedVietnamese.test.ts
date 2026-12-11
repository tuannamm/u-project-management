import fs from 'fs';
import path from 'path';

const SRC = path.resolve(__dirname, '..');
const VIETNAMESE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
// Source files that legitimately hold Vietnamese: locale data and accent-folding for search.
const ALLOWED = new Set(['components/kit/fold.ts']);

function sources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sources(full);
    return /\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

/** Drops comments (the repository keeps Vietnamese developer comments) but keeps strings and JSX text. */
function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((line) => line.replace(/(^|\s)\/\/.*$/, '$1')).join('\n');
}

it('has no hard-coded Vietnamese in TS/TSX outside locale files', () => {
  const offenders = sources(SRC).flatMap((file) => {
    const rel = path.relative(SRC, file).split(path.sep).join('/');
    if (ALLOWED.has(rel)) return [];
    return stripComments(fs.readFileSync(file, 'utf8')).split('\n')
      .map((line, index) => (VIETNAMESE.test(line) ? `${rel}:${index + 1}: ${line.trim().slice(0, 100)}` : ''))
      .filter(Boolean);
  });
  expect(offenders).toEqual([]);
});

it('keeps every Vietnamese and English locale file in sync', () => {
  const dir = path.join(SRC, 'i18n');
  const pairs = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
  for (const ns of pairs) {
    const vi = JSON.parse(fs.readFileSync(path.join(dir, ns, 'vi.json'), 'utf8')) as Record<string, string>;
    const en = JSON.parse(fs.readFileSync(path.join(dir, ns, 'en.json'), 'utf8')) as Record<string, string>;
    expect({ ns, missingInEn: Object.keys(vi).filter((k) => !en[k]) }).toEqual({ ns, missingInEn: [] });
    expect({ ns, missingInVi: Object.keys(en).filter((k) => !vi[k]) }).toEqual({ ns, missingInVi: [] });
  }
});
