// Vercel Serverless Function: /api/alpin-analys
// AI-coach Alpin: analyserar stillbilder ur en skidfilm mot kunskapsbanken
// och svarar med strukturerad JSON (se SVARSSCHEMA).
// Bara inloggade Supabase-användare — samma JWT-kontroll som /api/claude.

import { SYSTEM_PROMPT, SVARSSCHEMA, TID_PROMPT, TID_SCHEMA } from './_alpin-kunskap.js';

const SUPABASE_URL = 'https://nabylfjkuxoucliedhmz.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5hYnlsZmprdXhvdWNsaWVkaG16Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODkyOTExNTksImV4cCI6MjEwNDg2NzE1OX0.Rvk004ASwjHHid36xLZqbpxOzl8OsyvN17IDlQBeowI';

const MAX_BILDER = 20;
const MAX_BILD_BASE64 = 600_000; // ~450 kB per bild

const txt = (v, max = 400) => (typeof v === 'string' ? v.slice(0, max) : '');

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  // Auth
  const authHeader = req.headers.authorization || req.headers.Authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Inte inloggad' });
  }
  try {
    const userRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { Authorization: authHeader, apikey: SUPABASE_ANON_KEY }
    });
    if (!userRes.ok) return res.status(401).json({ error: 'Ogiltig token' });
  } catch (e) {
    return res.status(401).json({ error: 'Auth-fel: ' + e.message });
  }

  let body;
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  } catch (e) {
    return res.status(400).json({ error: 'Ogiltig JSON' });
  }

  const bilder = Array.isArray(body.bilder) ? body.bilder : [];
  if (bilder.length === 0) return res.status(400).json({ error: 'Inga bilder skickades' });
  if (bilder.length > MAX_BILDER) return res.status(400).json({ error: `Högst ${MAX_BILDER} bilder` });
  for (const b of bilder) {
    if (!b || typeof b.data !== 'string' || b.data.length > MAX_BILD_BASE64 || !/^[A-Za-z0-9+/=]+$/.test(b.data)) {
      return res.status(400).json({ error: 'Ogiltig bild' });
    }
  }

  const info = body.info || {};
  const kontext = [
    `Disciplin: ${txt(info.disciplin, 40) || 'okänd'}`,
    `Nivå: ${txt(info.niva, 40) || 'okänd'}`,
    `Ålder: ${txt(info.alder, 40) || 'okänd'}`,
    `Kameravinkel: ${txt(info.vinkel, 60) || 'okänd'}`,
    `Filmens längd: ${Number(info.langd_s) > 0 ? Number(info.langd_s).toFixed(1) + ' s' : 'okänd'}`,
    `Åkarens fokus just nu: ${txt(info.akarens_fokus) || 'inget angivet'}`,
    `Coachens fokus just nu: ${txt(info.coachens_fokus) || 'inget angivet'}`,
    `Åkarens fråga eller kommentar: ${txt(info.kommentar, 600) || 'ingen'}`,
    `Tidigare analys på samma disciplin: ${txt(info.tidigare, 1500) || 'ingen – detta är första analysen'}`
  ].join('\n');

  const tidslage = body.mode === 'tid';
  let tidText = '';
  if (tidslage) {
    const tt = body.tider || {};
    const akn = (Array.isArray(tt.akn) ? tt.akn : []).slice(0, 4).map((a) => txt(a?.namn, 30) + (Number(a?.officiell) > 0 ? ` (officiell tid ${Number(a.officiell).toFixed(2)} s)` : ''));
    const sek = (Array.isArray(tt.sektioner) ? tt.sektioner : []).slice(0, 12).map((x) =>
      `- ${txt(x?.namn, 60)}: ` + (Array.isArray(x?.tider) ? x.tider : []).slice(0, 4).map((v, i) => `${akn[i] || 'Åk ' + (i + 1)} ${Number(v).toFixed(2)} s`).join(', '));
    tidText = `Åk: ${akn.join(', ')}\nSektionstider ur filmen:\n${sek.join('\n')}\nTotalt från start till sista markeringen: ${txt(tt.totalt, 300)}`;
  }

  const rattelser = await hamtaCoachkontext(authHeader);
  const rattelseText = byggRattelseText(rattelser);

  const content = [{ type: 'text', text: `Underlag för analysen\n${kontext}${tidText ? '\n\nTidsjämförelse\n' + tidText : ''}${rattelseText ? '\n\n' + rattelseText : ''}\n\nHär kommer ${bilder.length} bilder${tidslage ? ', grupperade per sektion och åk' : ' ur filmen i tidsordning'}.` }];
  bilder.forEach((b, i) => {
    const t = Number(b.t);
    const etikett = tidslage && txt(b.etikett, 160) ? ` – ${txt(b.etikett, 160)}` : '';
    content.push({ type: 'text', text: `Bild ${i + 1}${etikett} – ${Number.isFinite(t) ? t.toFixed(2).replace('.', ',') + ' s' : ''}` });
    content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b.data } });
  });
  content.push({ type: 'text', text: tidslage
    ? 'Förklara var tiden vinns och tappas enligt läget för tidsjämförelse och svara enligt schemat. Bildnummer i "bilder" avser numren ovan.'
    : 'Analysera åkningen enligt referensramen och svara enligt schemat. Bildnummer i "bilder" avser numren ovan.' });

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return res.status(500).json({ error: 'API-nyckel saknas på servern (ANTHROPIC_API_KEY ej satt)' });

  try {
    const claudeRes = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-beta': 'server-side-fallback-2026-07-01',
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        model: 'claude-opus-5-5',
        max_tokens: 16000,
        system: tidslage ? SYSTEM_PROMPT + TID_PROMPT : SYSTEM_PROMPT,
        messages: [{ role: 'user', content }],
        output_config: {
          effort: body.effort === 'low' ? 'low' : 'medium',
          format: { type: 'json_schema', schema: tidslage ? TID_SCHEMA : SVARSSCHEMA }
        },
        fallbacks: 'default'
      })
    });
    const data = await claudeRes.json();
    if (!claudeRes.ok) {
      console.warn('Claude API fel:', claudeRes.status, data);
      return res.status(claudeRes.status).json({ error: data?.error?.message || 'Claude API-fel' });
    }
    if (data.stop_reason === 'refusal') {
      return res.status(422).json({ error: 'AI-coachen kunde inte analysera den här filmen.' });
    }
    if (data.stop_reason === 'max_tokens') {
      return res.status(502).json({ error: 'Svaret blev för långt och klipptes av. Försök igen.' });
    }
    const text = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
    let analys;
    try {
      analys = JSON.parse(text);
    } catch (e) {
      return res.status(502).json({ error: 'Kunde inte tolka AI-svaret' });
    }
    return res.status(200).json({ analys, modell: data.model, usage: data.usage, rattelser_anvanda: rattelser.length });
  } catch (e) {
    console.error('alpin-analys exception:', e);
    return res.status(500).json({ error: 'Claude API-fel: ' + e.message });
  }
}

// Åkarens senaste rättelser (från coach och åkaren själv), via Supabase med
// användarens egen inloggning. Saknas tabellerna eller går anropet fel
// görs analysen ändå, bara utan rättelser.
async function hamtaCoachkontext(authHeader) {
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/alpin_coachkontext`, {
      method: 'POST',
      headers: { Authorization: authHeader, apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
      body: '{}'
    });
    if (!r.ok) return [];
    const data = await r.json();
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export function byggRattelseText(rows) {
  if (!rows.length) return '';
  const datum = (d) => (d ? String(d).slice(0, 10) : '');
  const vem = (r) => (r.roll === 'coach' ? 'Coachen' : 'Åkaren');
  // Coachens rader först, sedan nyast först
  const sorted = [...rows].sort((a, b) => (a.roll === b.roll ? String(b.updated_at).localeCompare(String(a.updated_at)) : a.roll === 'coach' ? -1 : 1));
  const delar = [];

  const fokusRad = sorted.find((r) => txt(r.payload?.fokus));
  if (fokusRad) {
    const p = fokusRad.payload;
    delar.push(`${vem(fokusRad)}s satta fokus för åkaren (${datum(fokusRad.updated_at)}): ${txt(p.fokus, 200)}${txt(p.moment) ? ` – moment: ${txt(p.moment, 150)}` : ''}`);
  }

  const ord = new Map();
  for (const r of sorted) for (const o of (Array.isArray(r.payload?.ordlista) ? r.payload.ordlista : [])) {
    const fran = txt(o?.fran, 80).trim(), till = txt(o?.till, 80).trim();
    if (till && !ord.has((fran || till).toLowerCase())) ord.set((fran || till).toLowerCase(), fran ? `säg "${till}" i stället för "${fran}"` : `använd begreppet "${till}"`);
  }
  if (ord.size) delar.push('Ordlista:\n' + [...ord.values()].slice(0, 20).map((x) => '- ' + x).join('\n'));

  const rader = [];
  for (const r of sorted) {
    const p = r.payload || {};
    for (const pk of (Array.isArray(p.punkter) ? p.punkter : [])) {
      const bed = txt(pk?.bedomning, 20), om = txt(pk?.omskrivning, 500).trim().replace(/[.!?]+$/, '');
      if (!om && bed !== 'Fel' && bed !== 'Delvis') continue;
      rader.push(`- ${vem(r)}, ${r.disciplin || ''} ${datum(r.analys_datum)}: din punkt "${txt(pk.rubrik, 120)}" (cue "${txt(pk.cue, 120)}")` +
        (bed ? ` bedömdes ${bed}` : '') + (om ? `. Skrivet så här i stället: "${om}"` : '') + '.');
    }
    if (txt(p.kommentar)) rader.push(`- ${vem(r)} kommenterade analysen ${datum(r.analys_datum)}: "${txt(p.kommentar, 600)}"`);
  }
  if (rader.length) delar.push('Rättelser av tidigare analyser:\n' + rader.slice(0, 14).join('\n'));

  if (!delar.length) return '';
  return ('Coachens och åkarens rättelser (följ dem enligt avsnittet om coachens rättelser)\n' + delar.join('\n\n')).slice(0, 5000);
}
