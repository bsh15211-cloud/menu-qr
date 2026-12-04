// 식당목록에서 사용=O인 식당의 메뉴 시트를 읽어 data/<식당코드>.json 으로 저장합니다.
// GitHub Actions가 주기적으로 실행합니다. 외부 패키지 없음 (Node 20+).
import fs from 'node:fs';
import path from 'node:path';

const REGISTRY_ID = '1NTevE_lOeM1JFIQK4tOzHte1eHG8rxr2vlzrr1jKfBA';
const SHEETS = ['식당정보', '메뉴', '언어설정', '번역수정', '번역(자동)'];
const OUT = path.join(process.cwd(), 'data');

const gviz = (id, sheet) => 'https://docs.google.com/spreadsheets/d/' + id +
  '/gviz/tq?tqx=out:csv&headers=0&sheet=' + encodeURIComponent(sheet);

function parseCSV(t) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) { const c = t[i];
    if (q) { if (c == '"') { if (t[i + 1] == '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c == '"') q = true;
    else if (c == ',') { row.push(f); f = ''; }
    else if (c == '\n') { row.push(f); rows.push(row); row = []; f = ''; }
    else if (c != '\r') f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows;
}
// 테스트용: MENU_SRC=http://localhost:8765/mock 이면 로컬 CSV를 읽음
const SRC = process.env.MENU_SRC;
async function load(id, sheet) {
  const r = await fetch(SRC ? SRC + '/' + encodeURIComponent(sheet) + '.csv' : gviz(id, sheet));
  if (!r.ok) throw new Error(`${sheet}: HTTP ${r.status}`);
  return parseCSV(await r.text());
}

const reg = await load(REGISTRY_ID, '식당목록');
const active = new Map();
for (const x of reg.slice(1)) {
  const code = (x[0] || '').trim().toLowerCase();
  if (!code || (x[3] || '').trim().toUpperCase() !== 'O') continue;
  const m = (x[2] || '').match(/\/d\/([a-zA-Z0-9_-]+)/);
  if (m) active.set(code, m[1]);
}
fs.mkdirSync(OUT, { recursive: true });
let failed = 0;
for (const [code, id] of active) {
  try {
    const raw = await Promise.all(SHEETS.map(s => load(id, s)));
    const file = path.join(OUT, code + '.json');
    const body = JSON.stringify({ id, raw });
    const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    if (old !== body) { fs.writeFileSync(file, body); console.log('updated', code); }
  } catch (e) { failed++; console.log('failed', code, e.message); }
}
// 사용이 X가 되었거나 목록에서 빠진 식당의 저장본은 지웁니다.
for (const f of fs.readdirSync(OUT)) {
  if (f.endsWith('.json') && !active.has(f.slice(0, -5))) { fs.unlinkSync(path.join(OUT, f)); console.log('removed', f); }
}
console.log(`active ${active.size}, failed ${failed}`);
