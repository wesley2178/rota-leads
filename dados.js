import { SUPABASE } from './config.js';

const online = Boolean(SUPABASE.url && SUPABASE.chavePublica);
const base = SUPABASE.url.replace(/\/$/, '');
const guardar = (k, v) => localStorage.setItem('rota:' + k, JSON.stringify(v));
const ler = (k, p) => { try { return JSON.parse(localStorage.getItem('rota:' + k)) ?? p; } catch { return p; } };

export class PrecisaEntrar extends Error {}
export const usaConta = online;

async function autenticar(tipo, corpo) {
  const r = await fetch(`${base}/auth/v1/token?grant_type=${tipo}`, {
    method: 'POST', headers: { apikey: SUPABASE.chavePublica, 'Content-Type': 'application/json' }, body: JSON.stringify(corpo),
  });
  if (r.status === 429) throw new Error('Muitas tentativas seguidas. Espere alguns minutos.');
  if (r.status >= 400 && r.status < 500) {
    const { error_code: motivo } = await r.json().catch(() => ({}));
    if (tipo === 'refresh_token') throw new PrecisaEntrar('Sua sessão terminou. Entre de novo.');
    if (motivo && motivo !== 'invalid_credentials') throw new PrecisaEntrar(`O login foi recusado (${motivo}).`);
    throw new PrecisaEntrar(`E-mail ou senha não conferem. Confira letra por letra o e-mail: ${corpo.email}`);
  }
  if (!r.ok) throw new Error('O servidor não respondeu. Tente de novo em um minuto.');
  const s = await r.json();
  guardar('sessao', { acesso: s.access_token, renovar: s.refresh_token, vence: Date.now() + (s.expires_in - 60) * 1000 });
}

export const entrar = (email, password) => autenticar('password', { email: email.trim().toLowerCase(), password });
export function sair() { Object.keys(localStorage).filter((k) => k.startsWith('rota:')).forEach((k) => localStorage.removeItem(k)); }

async function pedir(rota, opcoes = {}) {
  let s = ler('sessao', null);
  if (!s) throw new PrecisaEntrar('');
  if (Date.now() > s.vence) { await autenticar('refresh_token', { refresh_token: s.renovar }); s = ler('sessao'); }
  const r = await fetch(`${base}/rest/v1/${rota}`, {
    ...opcoes, headers: { apikey: SUPABASE.chavePublica, Authorization: `Bearer ${s.acesso}`, 'Content-Type': 'application/json', ...opcoes.headers },
  });
  if (r.status === 401) throw new PrecisaEntrar('Sua sessão terminou. Entre de novo.');
  if (!r.ok) throw new Error('Servidor respondeu ' + r.status);
  return opcoes.method ? null : r.json();
}

async function buscar() {
  if (online) {
    const [rs, st] = await Promise.all([pedir('rodadas?select=conteudo&order=id.desc&limit=14'), pedir('status?select=lead_id,status')]);
    return { rodadas: rs.map((r) => r.conteudo), status: Object.fromEntries(st.map((s) => [s.lead_id, s.status])) };
  }
  const r = await fetch('api/rodadas');
  if (!r.ok) throw new Error('Servidor respondeu ' + r.status);
  return r.json();
}

async function enviar(id, status, quando) {
  if (online) {
    return pedir('status?on_conflict=lead_id', {
      method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify([{ lead_id: id, status, atualizado_em: quando }]),
    });
  }
  const r = await fetch('api/status', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, status, quando }) });
  if (!r.ok) throw new Error('Servidor respondeu ' + r.status);
}

// Sem sinal na rua: a marcação fica na fila e vai quando a internet voltar.
export async function esvaziarFila() {
  for (const [id, s] of Object.entries(ler('fila', {}))) {
    await enviar(id, s.status, s.quando);
    const f = ler('fila', {});
    if (f[id]?.quando === s.quando) { delete f[id]; guardar('fila', f); }
  }
}

export async function marcar(id, status) {
  guardar('fila', { ...ler('fila', {}), [id]: { status, quando: new Date().toISOString() } });
  try { await esvaziarFila(); return true; } catch (e) { if (e instanceof PrecisaEntrar) throw e; return false; }
}

export async function carregar() {
  let dados, semSinal = false;
  try {
    await esvaziarFila();
    dados = await buscar();
    guardar('dados', dados);
  } catch (e) {
    if (e instanceof PrecisaEntrar) throw e;
    dados = ler('dados', null);
    if (!dados) throw e;
    semSinal = true;
  }
  for (const [id, s] of Object.entries(ler('fila', {}))) dados.status[id] = s.status;
  return { ...dados, semSinal };
}
