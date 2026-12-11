// Vercel Serverless Function: /api/alpin-analys
// AI-coach Alpin: analyserar stillbilder ur en skidfilm mot kunskapsbanken
// och svarar med strukturerad JSON (se SVARSSCHEMA).
// Bara inloggade Supabase-användare — samma JWT-kontroll som /api/claude.

import { SYSTEM_PROMPT, SVARSSCHEMA } from './_alpin-kunskap.js';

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

  const content = [{ type: 'text', text: `Underlag för analysen\n${kontext}\n\nHär kommer ${bilder.length} bilder ur filmen i tidsordning.` }];
  bilder.forEach((b, i) => {
    const t = Number(b.t);
    content.push({ type: 'text', text: `Bild ${i + 1} – ${Number.isFinite(t) ? t.toFixed(1).replace('.', ',') + ' s' : ''}` });
    content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b.data } });
  });
  content.push({ type: 'text', text: 'Analysera åkningen enligt referensramen och svara enligt schemat. Bildnummer i "bilder" avser numren ovan.' });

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
        system: SYSTEM_PROMPT,
        messages: [{ role: 'user', content }],
        output_config: {
          effort: body.effort === 'low' ? 'low' : 'medium',
          format: { type: 'json_schema', schema: SVARSSCHEMA }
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
    return res.status(200).json({ analys, modell: data.model, usage: data.usage });
  } catch (e) {
    console.error('alpin-analys exception:', e);
    return res.status(500).json({ error: 'Claude API-fel: ' + e.message });
  }
}
