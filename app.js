import { carregar, marcar, entrar, sair, esvaziarFila, usaConta, PrecisaEntrar } from './dados.js';

const STATUS = [['novo', 'Ainda não visitei'], ['visitado', 'Visitado'], ['interessado', 'Interessado'], ['voltar depois', 'Voltar depois'], ['fechado', 'Fechado'], ['descartado', 'Descartado']];
const app = document.getElementById('app');
let dados, escolhida;

// Tudo entra como texto puro: parte do conteúdo veio da internet.
function el(tag, props = {}, ...filhos) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (k in n && k !== 'list') n[k] = v; else n.setAttribute(k, v);
  }
  n.append(...filhos.flat(Infinity).filter((f) => f !== null && f !== undefined && f !== false && f !== ''));
  return n;
}

let relogio;
function recado(t) {
  const r = document.getElementById('recado');
  r.textContent = t; r.classList.add('visivel');
  clearTimeout(relogio); relogio = setTimeout(() => r.classList.remove('visivel'), 3500);
}

const maps = (u) => (/^https:\/\/www\.google\.com\/maps\//.test(u || '') ? u : null);
const fone = (t) => { const d = String(t || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, ''); return d.length === 10 || d.length === 11 ? d : ''; };
const foneBonito = (d) => `(${d.slice(0, 2)}) ${d.slice(2, -4)}-${d.slice(-4)}`;
const RAMOS = { calcados: 'calçados', autopecas: 'autopeças', 'material de construcao': 'material de construção', eletronicos: 'eletrônicos' };
const maiuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const dia = (d) => new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });

function idade(abertura) {
  if (!abertura) return '';
  const m = Math.floor((Date.now() - new Date(abertura)) / 2629800000);
  if (m < 1) return 'Aberta este mês';
  if (m < 12) return `Aberta há ${m} ${m === 1 ? 'mês' : 'meses'}`;
  const a = Math.floor(m / 12);
  return `Aberta há ${a} ${a === 1 ? 'ano' : 'anos'}`;
}

function parada(l, n) {
  const tel = fone(l.telefone);
  const insta = /^@?([\w.]{2,30})$/.exec((l.instagram || '').trim())?.[1];
  const item = el('li', { className: 'parada' });
  const pintar = (s) => { item.dataset.status = s; };
  pintar(dados.status[l.id] || 'novo');

  const seletor = el('select', { id: 'st-' + l.id, onchange: async (e) => {
    const s = e.target.value;
    dados.status[l.id] = s; pintar(s); placar();
    try { recado((await marcar(l.id, s)) ? 'Status salvo' : 'Sem internet. Guardei aqui e envio depois.'); }
    catch (erro) { if (erro instanceof PrecisaEntrar) telaEntrar(erro.message); }
  } }, STATUS.map(([v, t]) => el('option', { value: v, selected: (dados.status[l.id] || 'novo') === v }, t)));

  const endereco = [l.endereco, l.bairro].filter(Boolean).join(', ');
  item.append(
    el('span', { className: 'numero', ariaHidden: 'true' }, String(n)),
    el('article', {},
      el('header', {},
        el('h2', {}, l.nome),
        el('p', { className: 'nota', ariaLabel: `Nota ${l.nota} de 10` }, String(l.nota)),
      ),
      el('p', { className: 'ramo' }, [maiuscula(RAMOS[l.ramo] || l.ramo || ''), idade(l.abertura)].filter(Boolean).join('. ')),
      el('p', { className: 'endereco' }, endereco),
      l.soCadastro && el('p', { className: 'conferir' }, 'Só achei o cadastro. ', el('a', { href: 'https://www.google.com/search?' + new URLSearchParams({ q: `${l.nome} ${l.endereco || ''} Sobral CE` }), target: '_blank', rel: 'noopener' }, 'Conferir no Google'), ' antes de ir.'),
      l.horario && el('p', { className: 'horario' }, l.horario),
      el('div', { className: 'acoes' },
        tel ? el('a', { className: 'ligar', href: 'tel:+55' + tel }, 'Ligar ', el('span', {}, foneBonito(tel))) : el('p', { className: 'semfone' }, 'Sem telefone público'),
        el('a', { className: 'ir', target: '_blank', rel: 'noopener', href: 'https://www.google.com/maps/dir/?' + new URLSearchParams({ api: 1, destination: endereco + ', Sobral - CE' }) }, 'Ir até lá'),
      ),
      l.roteiro && el('section', { className: 'fala' }, el('h3', {}, 'Fala de 30 segundos'), el('p', {}, l.roteiro)),
      el('details', {}, el('summary', {}, 'Pitch, objeções e ficha'),
        l.pitch && el('h3', {}, 'Pitch'), l.pitch && el('p', {}, l.pitch),
        l.pitch && el('button', { type: 'button', className: 'copiar', onclick: async () => { try { await navigator.clipboard.writeText(l.pitch); recado('Pitch copiado'); } catch { recado('Não consegui copiar. Segure o texto para selecionar.'); } } }, 'Copiar pitch'),
        (l.objecoes || []).map((o) => [el('h3', {}, `“${o.objecao}”`), el('p', {}, o.resposta)]),
        el('h3', {}, 'Sobre a loja'), el('p', {}, [l.descricao, l.porque].filter(Boolean).join(' ')),
        el('p', {}, 'Maquininha atual: ' + (l.maquininha || 'não identificada')),
        insta && el('p', {}, el('a', { href: 'https://www.instagram.com/' + insta, target: '_blank', rel: 'noopener' }, 'Instagram @' + insta)),
      ),
      el('div', { className: 'status' }, el('label', { htmlFor: 'st-' + l.id }, 'Status'), seletor),
    ));
  return item;
}

function placar() {
  const r = dados.rodadas[escolhida];
  const feitas = r.leads.filter((l) => (dados.status[l.id] || 'novo') !== 'novo').length;
  document.getElementById('placar').textContent = feitas ? `${feitas} de ${r.leads.length} com retorno marcado` : `${r.leads.length} ${r.leads.length === 1 ? 'loja' : 'lojas'} para visitar`;
}

function tela() {
  if (!dados.rodadas.length) return app.replaceChildren(el('div', { className: 'aviso' }, el('h1', {}, 'Nenhuma rota ainda'), el('p', {}, 'Digite /rodada no Claude Code, no computador. As lojas aparecem aqui quando a rodada terminar.')));
  const r = dados.rodadas[escolhida];
  const reserva = Object.entries(r.reserva || {}).sort((a, b) => b[1] - a[1]);
  const total = reserva.reduce((s, [, n]) => s + n, 0);
  app.replaceChildren(
    el('div', { className: 'topo' },
      dados.rodadas.length > 1
        ? el('select', { className: 'dias', ariaLabel: 'Escolher a rota', onchange: (e) => { escolhida = +e.target.value; tela(); } }, dados.rodadas.map((x, i) => el('option', { value: i, selected: i === escolhida }, `${maiuscula(dia(x.data))}, ${x.bairro}`)))
        : el('p', { className: 'dias' }, maiuscula(dia(r.data))),
      el('h1', { className: 'placa' }, r.bairro),
      el('p', { id: 'placar' }),
      dados.semSinal && el('p', { className: 'offline' }, 'Sem conexão. Mostrando a última rota salva.'),
      maps(r.rota?.completa) && el('a', { className: 'rota', href: r.rota.completa, target: '_blank', rel: 'noopener' }, 'Abrir rota completa'),
      r.rota?.partes?.length > 1 && el('div', { className: 'partes' }, el('span', {}, 'Se faltar parada no mapa:'), r.rota.partes.map((p, i) => maps(p) && el('a', { href: p, target: '_blank', rel: 'noopener' }, `Parte ${i + 1}`))),
    ),
    el('ol', { className: 'lista' }, r.leads.map((l, i) => parada(l, i + 1))),
    el('section', { className: 'reserva' }, el('h2', {}, total ? `${total} leads na reserva` : 'Reserva vazia'),
      total ? el('ul', {}, reserva.map(([b, n]) => el('li', {}, el('span', {}, b), el('b', {}, String(n))))) : el('p', {}, 'Os leads bons que sobrarem de cada rodada ficam guardados aqui, por bairro.')),
    usaConta ? el('button', { type: 'button', className: 'sair', onclick: () => { sair(); telaEntrar(''); } }, 'Sair da conta') : '',
  );
  placar();
}

function telaEntrar(motivo) {
  const erro = el('p', { className: 'erro', role: 'alert' }, motivo);
  const botao = el('button', { type: 'submit' }, 'Entrar');
  const senha = el('input', { type: 'password', name: 'senha', autocomplete: 'current-password', required: true });
  const ver = el('input', { type: 'checkbox', onchange: () => { senha.type = ver.checked ? 'text' : 'password'; } });
  app.replaceChildren(el('form', { className: 'entrar', onsubmit: async (e) => {
    e.preventDefault(); botao.disabled = true; erro.textContent = '';
    const f = new FormData(e.target);
    try { await entrar(f.get('email'), f.get('senha')); await abrir(); } catch (x) { erro.textContent = x.message; botao.disabled = false; }
  } }, el('h1', { className: 'placa' }, 'Rota de leads'),
  el('label', {}, 'E-mail', el('input', { type: 'email', name: 'email', autocomplete: 'username', required: true })),
  el('label', {}, 'Senha', senha), el('label', { className: 'ver' }, ver, 'Mostrar senha'), erro, botao));
}

async function abrir() {
  try { dados = await carregar(); escolhida = 0; tela(); }
  catch (e) {
    if (e instanceof PrecisaEntrar) return telaEntrar(e.message);
    app.replaceChildren(el('div', { className: 'aviso' }, el('h1', {}, 'Não consegui abrir a rota'), el('p', {}, 'Confira a internet e tente de novo.'), el('button', { type: 'button', onclick: abrir }, 'Tentar de novo')));
  }
}

window.addEventListener('online', () => esvaziarFila().catch(() => {}));
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
abrir();
