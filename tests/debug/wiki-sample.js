// How predictive the address bar's Wikipedia panel is, on subjects nobody picked: a random sample of
// yesterday's most read articles (pt and en), each typed in mechanical variations (as typed, half typed,
// as a question, with an extra word, with a typo), plus searches that must not show a panel.
// Runs the real lookup (main/features/smart-answers.js) in plain Node against the real Wikipedia: no window opens.
//   node tests/debug/wiki-sample.js · KONA_WS_N=20 (subjects per language) · KONA_WS_SEED=1
const { load, mockIpc } = require('../unit/helpers');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const net = { fetch: (u) => fetch(u, { headers: { 'User-Agent': 'Kona browser tests (address bar answers)' } }) };
const ipc = mockIpc();
const electron = { session: { fromPartition: () => ({ fetch: (u, o) => fetch(u, { ...o, headers: { ...o.headers, 'User-Agent': 'Kona browser tests (address bar answers)' } }) }) },
  app: { getLocale: () => 'pt-BR', getSystemLocale: () => 'pt-BR' } };
load('main/features/smart-answers.js', { electron, '../ipc': ipc }, { process, AbortSignal }).registerSmartAnswers();
const N = Number(process.env.KONA_WS_N || 20);
let seed = Number(process.env.KONA_WS_SEED || 1);
const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const plain = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const base = (t) => t.replace(/\s*\(.*\)\s*$/, '').trim();

async function topArticles(lang) {
  const d = new Date(Date.now() - 2 * 864e5);
  const p = (n) => String(n).padStart(2, '0');
  const r = await net.fetch(`https://wikimedia.org/api/rest_v1/metrics/pageviews/top/${lang}.wikipedia/all-access/${d.getUTCFullYear()}/${p(d.getUTCMonth() + 1)}/${p(d.getUTCDate())}`);
  const list = (await r.json()).items[0].articles.map((a) => a.article.replace(/_/g, ' '))
    .filter((t) => !/:/.test(t) && !/^(Main Page|Página principal)$/.test(t)).slice(0, 200);
  const out = [];
  while (out.length < N && list.length) out.push(list.splice(Math.floor(rand() * list.length), 1)[0]);
  return out;
}
/** The ways a person types a subject. */
function variants(t, lang) {
  const b = base(t), low = plain(b);
  const v = [['as typed', low]];
  const w = low.split(' ');
  if (low.length >= 8) v.push(['half typed', low.slice(0, Math.max(5, Math.ceil(low.length * 0.6)))]);
  v.push(['question', `${lang === 'pt' ? 'o que é' : 'what is'} ${low}`]);
  v.push(['extra word', `${low} ${lang === 'pt' ? 'história' : 'history'}`]);
  const i = w.reduce((a, x, j) => (x.length > w[a].length ? j : a), 0);
  if (w[i].length >= 5) { const x = w[i], k = 1 + Math.floor(rand() * (x.length - 3)); const ww = [...w]; ww[i] = x.slice(0, k) + x[k + 1] + x[k] + x.slice(k + 2); v.push(['typo', ww.join(' ')]); }
  return v;
}
// half of these were not looked at while writing the rules (the second line)
const NEGATIVE = ['como fazer bolo de cenoura', 'melhor pizza perto de mim', 'comprar tênis nike barato', 'previsão do tempo amanhã', 'how to tie a tie',
  'cheap flights to paris', 'best laptop 2026', 'receita de pão caseiro', 'login gmail', 'horário de funcionamento farmácia', 'quanto custa um iphone',
  'frases de bom dia', 'nike shoes sale', 'restaurants near me', 'como baixar video do youtube',
  'onde assistir flamengo hoje', 'ingresso show coldplay', 'what to watch tonight', 'dicas para dormir melhor', 'emprego home office', 'como emagrecer rápido',
  'aluguel apartamento centro', 'pizza delivery', 'presente para namorada', 'why is the sky blue', 'promoção passagem aérea', 'netflix lançamentos'];

(async () => {
  const ask = (q) => ipc.call('smart:wiki', {}, q, 'en').then((c) => c && { title: c.title, qid: c.qid }, () => 'error');
  // the subject's Wikidata id: the same subject in another language's Wikipedia counts as right
  const qidOf = async (lang, t) => { try { const r = await net.fetch(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(t.replace(/ /g, '_'))}`); return (await r.json()).wikibase_item || ''; } catch { return ''; } };
  const stats = {}; const misses = []; const wrong = []; let errors = 0;
  const tally = (kind, ok) => { stats[kind] ||= [0, 0]; stats[kind][1]++; if (ok) stats[kind][0]++; };
  try {
    for (const lang of ['pt', 'en']) {
      const subjects = await topArticles(lang);
      console.log('R subjects', lang, JSON.stringify(subjects));
      for (const t of subjects) {
        const qid = await qidOf(lang, t);
        for (const [kind, q] of variants(t, lang)) {
          let got = await ask(q).catch(() => 'error'); await sleep(700);
          if (got === 'error') { await sleep(5000); got = await ask(q).catch(() => 'error'); errors++; } // rate limited: once more, later
          if (got === 'error') { misses.push(`${kind}: "${q}" (${t}) — unreachable`); continue; }
          const ok = !!got && ((qid && got.qid === qid) || plain(base(got.title)) === plain(base(t)));
          tally(kind, ok);
          if (!got) misses.push(`${kind}: "${q}" (${t})`);
          else if (!ok) wrong.push(`${kind}: "${q}" → ${got.title} (expected ${t})`);
        }
      }
    }
    for (const q of NEGATIVE) { const got = await ask(q).catch(() => null); await sleep(700); tally('must not show', !got || got === 'error'); if (got && got !== 'error') wrong.push(`must not show: "${q}" → ${got.title}`); }
    console.log('R requests retried after a failure:', errors);
    for (const [k, [a, n]] of Object.entries(stats)) console.log('R', k.padEnd(14), `${a}/${n}`, `${Math.round((100 * a) / n)}%`);
    console.log('R --- nothing shown'); misses.forEach((m) => console.log('R  ', m));
    console.log('R --- shown, but another subject'); wrong.forEach((m) => console.log('R  ', m));
  } catch (e) { console.log('R FAIL', e.stack); }
})();
