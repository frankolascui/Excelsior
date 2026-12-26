// Duelos de amigos contra un Supabase simulado: liga, retar a un fantasma y revancha.
// Build: VITE_SUPABASE_URL=https://fake.supabase.co VITE_SUPABASE_ANON_KEY=x npx vite build --mode single --outDir dist-cloud
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const url = pathToFileURL(path.resolve('dist-cloud/index.html')).href;
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' }).catch(() => chromium.launch());
const check = (cond, msg) => { if (!cond) { console.error('FALLO:', msg); process.exitCode = 1; } else console.log('ok:', msg); };
const ME = '11111111-1111-1111-1111-111111111111';
const ANA = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const LEO = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const USER = { id: ME, email: 'nico@test.com', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };

// Semana actual y anterior (lunes, hora local), como las publica la app.
const monday = (weeksAgo) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 7 * weeksAgo); return d; };
const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const weeks = (xp, prev) => ({ week: { key: key(monday(0)), xp, deep: 95, habits: 4 }, prev: { key: key(monday(1)), xp: prev, deep: 0, habits: 0 } });
const prof = (user_id, tag, name, level, extra = {}) => ({
  user_id, tag, name, bio: '', photo: null, level, xp: level * 100, avatar_index: 1, avatar_name: 'Iniciado',
  stats: { attrs: { voluntad: 3, sabiduria: 2 }, achievements: 7, deepHours: 12, bosses: 2 }, ...extra,
});
const db = {
  saves: null,
  profiles: [prof(ANA, 'Ana#0001', 'Ana', 4), prof(LEO, 'Leo#0002', 'Leo', 6, { bio: 'Opositando y entrenando.' })]
    .map((p) => ({ ...p, stats: { ...p.stats, ...(p.user_id === LEO ? weeks(240, 90) : weeks(0, 0)), ...(p.user_id === LEO ? { title: 'Rompespejos', arena: { foco: 90, habitos: 4, misiones: 60, power: 190, cups: 260, daimon: { nature: 'misiones', hour: 'noche', eyes: [true, false, true, true, true, false, true], cracks: 2, gold: 1, marks: ['minotauro'] }, last: [{ v: ME, w: true, d: key(new Date()) }] } } : {}) } })),
  friendships: [{ requester: LEO, addressee: ME, status: 'accepted', created_at: new Date().toISOString() }, { requester: ME, addressee: ANA, status: 'accepted', created_at: new Date().toISOString() }],
};
const val = (v) => decodeURIComponent(v);
function filter(rows, params) {
  return rows.filter((r) => [...params].every(([k, v]) => {
    if (k === 'select' || k === 'on_conflict') return true;
    if (k === 'or') {
      const pairs = [...v.matchAll(/requester\.eq\.([\w-]+),addressee\.eq\.([\w-]+)/g)];
      return pairs.some(([, a, b]) => r.requester === a && r.addressee === b);
    }
    const [op, ...rest] = v.split('.');
    const arg = rest.join('.');
    if (op === 'eq') return String(r[k]) === arg;
    if (op === 'in') return arg.slice(1, -1).split(',').includes(String(r[k]));
    if (op === 'ilike') return String(r[k]).toLowerCase() === arg.replace(/\\(.)/g, '$1').toLowerCase();
    return true;
  }));
}

async function fake(ctx) {
  await ctx.route('https://fake.supabase.co/**', async (route) => {
    const r = route.request();
    const u = new URL(r.url());
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const one = (r.headers().accept ?? '').includes('pgrst.object');
    const json = (status, body) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const out = (rows) => json(200, one ? rows[0] ?? null : rows);
    if (u.pathname === '/auth/v1/otp') return json(200, {});
    if (u.pathname === '/auth/v1/verify') return json(200, { access_token: 'at', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'rt', user: USER });
    if (u.pathname === '/rest/v1/saves') {
      if (r.method() === 'GET') return json(200, db.saves ? [db.saves] : []);
      // Escritura condicional (PATCH … updated_at=eq.X) o alta (POST), como hace cloud.ts.
      const b = r.postDataJSON();
      const row = Array.isArray(b) ? b[0] : b;
      if (r.method() === 'PATCH') {
        if (!db.saves || db.saves.updated_at !== u.searchParams.get('updated_at')?.replace(/^eq\./, '')) return json(200, []);
        db.saves = { ...db.saves, ...row };
        return json(200, [{ updated_at: db.saves.updated_at }]);
      }
      if (db.saves) return json(409, { code: '23505', message: 'duplicate key value' });
      db.saves = row;
      return json(201, [{ updated_at: row.updated_at }]);
    }
    const p = u.searchParams;
    if (u.pathname === '/rest/v1/profiles') {
      if (r.method() === 'GET') return out(filter(db.profiles, p));
      if (r.method() === 'POST') {
        const b = r.postDataJSON();
        if (b.user_id !== ME) return json(403, { code: '42501', message: 'rls' });
        if (db.profiles.some((x) => x.tag.toLowerCase() === b.tag.toLowerCase())) return json(409, { code: '23505', message: 'duplicate key' });
        const row = { bio: '', photo: null, ...b };
        db.profiles.push(row);
        return out([row]);
      }
      if (r.method() === 'PATCH') {
        const rows = filter(db.profiles, p).filter((x) => x.user_id === ME);
        rows.forEach((x) => Object.assign(x, r.postDataJSON()));
        return out(rows);
      }
    }
    if (u.pathname === '/rest/v1/friendships') {
      const mine = db.friendships.filter((f) => f.requester === ME || f.addressee === ME);
      if (r.method() === 'GET') return out(mine);
      if (r.method() === 'POST') {
        const b = r.postDataJSON();
        db.friendships.push({ status: 'pending', created_at: new Date().toISOString(), ...b });
        return route.fulfill({ status: 201, headers: cors });
      }
      if (r.method() === 'PATCH') {
        filter(mine, p).filter((f) => f.addressee === ME).forEach((f) => Object.assign(f, r.postDataJSON()));
        return route.fulfill({ status: 204, headers: cors });
      }
      if (r.method() === 'DELETE') {
        const gone = new Set(filter(mine, p));
        db.friendships = db.friendships.filter((f) => !gone.has(f));
        return route.fulfill({ status: 204, headers: cors });
      }
    }
    if (u.pathname === '/auth/v1/logout') return route.fulfill({ status: 204, headers: cors });
    if (u.pathname === '/rest/v1/rpc/delete_my_account') {
      db.deleted = true;
      db.saves = null;
      db.profiles = db.profiles.filter((x) => x.user_id !== ME);
      db.friendships = db.friendships.filter((f) => f.requester !== ME && f.addressee !== ME);
      return route.fulfill({ status: 204, headers: cors });
    }
    if (u.pathname === '/rest/v1/rpc/recommended_friends') {
      const related = new Set(db.friendships.flatMap((f) => [f.requester, f.addressee]));
      return json(200, db.profiles.filter((x) => x.user_id !== ME && !related.has(x.user_id)).map((x) => ({ ...x, mutual: 0 })));
    }
    return json(404, {});
  });
}

const out = process.argv[2] ?? 'e2e';
const errors = [];
for (const [name, vp, mode] of [['pc', { width: 1440, height: 900 }, 'dark'], ['movil', { width: 390, height: 844 }, 'light']]) {
  db.saves = null; db.profiles = db.profiles.filter((x) => x.user_id !== ME);
  const ctx = await browser.newContext({ viewport: vp });
  await fake(ctx);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  const t = Date.now() - 86_400_000;
  const state = { version: 6, profile: { name: 'Nico', createdAt: t - 9 * 86_400_000 }, quests: [], habits: [], events: [], habitCompletions: [], sessions: [{ id: 's', startedAt: t - 6e6, endedAt: t, minutes: 100, questId: null }],
    activeTimer: null, kingdoms: [], goals: [], rewards: [], purchases: [], bosses: [], xp: [{ id: 'x', at: t, amount: 3000, source: 'quest', sourceId: 'o', label: 'x', attributes: {} }],
    tours: ['intro', 'reinos', 'arena', 'gremios', 'v3'], newsSeen: '99', ascended: [] };
  await page.evaluate(([s, m]) => { localStorage.setItem('excelsior:v1', s); localStorage.setItem('excelsior:guest', '1'); localStorage.setItem('excelsior:mode', m); }, [JSON.stringify(state), mode]);
  await page.reload();
  await page.evaluate(() => { location.hash = '#social'; });
  await page.fill('#login-email', 'nico@test.com');
  await page.click('text=Enviarme un código');
  await page.fill('#login-code', '123456');
  await page.click('button:has-text("Entrar")');
  await page.waitForSelector('.friend-duels', { timeout: 8000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/social-${name}.png` });
  check(await page.locator('.revenge').innerText().then((x) => x.includes('Leo')), `${name}: avisa de que Leo venció a tu fantasma`);
  check(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, `${name}: sin scroll lateral`);
  check(typeof db.profiles.find((x) => x.user_id === ME)?.stats?.arena?.power === 'number', `${name}: publica tu ficha de la Arena`);
  await page.click('.revenge button');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${out}/social-${name}-duelo.png` });
  check(await page.isVisible('#duel-h:has-text("Contra Leo")'), `${name}: la revancha abre el duelo`);
  await ctx.close();
}
check(errors.length === 0, `sin errores ${errors.join(' | ')}`);
await browser.close();
