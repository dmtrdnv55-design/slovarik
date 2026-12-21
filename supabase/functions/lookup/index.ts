// Meowcabulary: перевод слова (Supabase Edge Function «lookup»).
// Яндекс.Словарь → варианты перевода, транскрипция, часть речи, пример.
// Если Яндекс не знает слово, ключ не подошёл или кончился лимит — Google Переводчик (один вариант).
// Секрет функции: YANDEX_KEY (Edge Functions → Secrets). Вызывать могут только вошедшие пользователи.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const POS: Record<string, string> = {
  'существительное': 'сущ.', 'глагол': 'гл.', 'прилагательное': 'прил.', 'наречие': 'нареч.',
  'местоимение': 'мест.', 'предлог': 'предл.', 'союз': 'союз', 'междометие': 'межд.',
  'числительное': 'числ.', 'причастие': 'прич.', 'деепричастие': 'деепр.', 'частица': 'част.',
  'noun': 'сущ.', 'verb': 'гл.', 'adjective': 'прил.', 'adverb': 'нареч.', 'pronoun': 'мест.',
  'preposition': 'предл.', 'conjunction': 'союз', 'interjection': 'межд.', 'numeral': 'числ.',
  'participle': 'прич.', 'adverbial participle': 'деепр.', 'particle': 'част.',
};

// deno-lint-ignore no-explicit-any
type Def = any;

async function dict(text: string, lang: string): Promise<Def[]> {
  const key = Deno.env.get('YANDEX_KEY');
  if (!key) { why.push('нет YANDEX_KEY'); return []; }
  const url = 'https://dictionary.yandex.net/api/v1/dicservice.json/lookup?key=' + encodeURIComponent(key) +
    '&lang=' + lang + '&ui=ru&text=' + encodeURIComponent(text);
  try {
    const r = await fetch(url);
    if (!r.ok) { why.push('yandex ' + r.status); return []; }   // нет ключа / лимит / ошибка — уйдём в Google
    return (await r.json()).def || [];
  } catch (e) { why.push('yandex ' + String(e).slice(0, 80)); return []; }
}

const why: string[] = [];
async function google(text: string, sl: string, tl: string): Promise<string> {
  const url = 'https://translate.googleapis.com/translate_a/single?client=gtx&dt=t&sl=' + sl + '&tl=' + tl +
    '&q=' + encodeURIComponent(text);
  try {
    const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0' } });
    if (!r.ok) { why.push('google ' + r.status); return ''; }
    const j = await r.json();
    return (j[0] || []).map((x: string[]) => x[0]).join('').trim();
  } catch (e) { why.push('google ' + String(e).slice(0, 80)); return ''; }
}

// Запасной переводчик: Google с серверов Supabase часто отвечает 429, тогда — MyMemory.
async function backup(text: string, sl: string, tl: string): Promise<string> {
  const g = await google(text, sl, tl);
  if (g && g.toLowerCase() !== text.toLowerCase()) return g;
  try {
    const r = await fetch('https://api.mymemory.translated.net/get?langpair=' + sl + '%7C' + tl + '&q=' + encodeURIComponent(text));
    if (!r.ok) { why.push('mymemory ' + r.status); return ''; }
    const t = String((await r.json())?.responseData?.translatedText || '').trim().replace(/[.!]+$/, '');
    if (!t || t.toLowerCase() === text.toLowerCase() || /MYMEMORY WARNING/i.test(t)) { why.push('mymemory пусто'); return ''; }
    return t;
  } catch (e) { why.push('mymemory ' + String(e).slice(0, 80)); return ''; }
}

async function lookup(q: string) {
  if (!q) return { error: 'notfound' };
  const isRu = /[а-яё]/i.test(q);
  let word = q;
  if (isRu) {
    const d = await dict(q.toLowerCase(), 'ru-en');
    word = (d[0]?.tr?.[0]?.text) || await backup(q, 'ru', 'en') || q;
  }
  const defs = await dict(word.toLowerCase(), 'en-ru');
  if (!defs.length) {
    const t = isRu ? q : await backup(word, 'en', 'ru');
    if (!t) return { error: 'notfound', why: why.join('; ') };
    return { word, ipa: '', pos: '', translations: [t], example: '', example_ru: '', source: 'backup' };
  }
  const tr: string[] = [], seen: Record<string, 1> = {};
  let ex = '', exRu = '';
  for (const d of defs) for (const t of d.tr || []) {
    for (const s of [t, ...(t.syn || [])]) {
      const k = String(s.text).toLowerCase();
      if (!seen[k] && tr.length < 8) { seen[k] = 1; tr.push(s.text); }
    }
    if (!ex && t.ex?.[0]) { ex = t.ex[0].text; exRu = t.ex[0].tr?.[0]?.text || ''; }
  }
  const pos = [...new Set(defs.map((d: Def) => POS[d.pos] || d.pos).filter(Boolean))].join(', ');
  const ts = defs[0].ts;
  return { word: defs[0].text, ipa: ts ? '[' + ts + ']' : '', pos, translations: tr, example: ex, example_ru: exRu, source: 'yandex' };
}

async function signedIn(req: Request): Promise<boolean> {
  const auth = req.headers.get('authorization') || '', apikey = req.headers.get('apikey') || '';
  if (!auth.startsWith('Bearer ') || auth.length < 40) return false;
  try {
    const r = await fetch(Deno.env.get('SUPABASE_URL') + '/auth/v1/user', { headers: { authorization: auth, apikey } });
    return r.ok;
  } catch { return false; }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  why.length = 0;
  if (!(await signedIn(req))) return new Response(JSON.stringify({ error: 'auth' }), { status: 401, headers: { ...CORS, 'content-type': 'application/json' } });
  let q = '';
  try { q = String((await req.json()).q || '').trim().slice(0, 100); } catch { /* пусто */ }
  const res = await lookup(q);
  return new Response(JSON.stringify(res), { headers: { ...CORS, 'content-type': 'application/json; charset=utf-8' } });
});
