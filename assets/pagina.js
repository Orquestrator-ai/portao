const ALFABETO = [...Array(92).keys()].map((i) => String.fromCharCode(i + 35)).filter((c) => !'\\"&<>`'.includes(c)).join(''), BASE_N = ALFABETO.length;
const VALE = Object.fromEntries([...ALFABETO].map((c, i) => [c, i])), dois = (s, i) => VALE[s[2 * i]] * BASE_N + VALE[s[2 * i + 1]], MINUTO = 60000, MIN_DIA = 1440;
const SIGLAS = { LA: 'TAM', AD: 'AZU', G3: 'GLO', AA: 'AAL', TP: 'TAP', DL: 'DAL', UA: 'UAL', AF: 'AFR', BA: 'BAW' }, VOLTA = { ...Object.fromEntries(Object.entries(SIGLAS).map(([a, b]) => [b, a])), ACN: 'AD' };
function codigoDoVoo(texto) {
    const n = texto.toUpperCase().replace(/[^A-Z0-9]/g, ''), bruto = /^[A-Z]{3}/.test(n) ? n : SIGLAS[n.slice(0, 2)] ? SIGLAS[n.slice(0, 2)] + n.slice(2) : n;
    if (!/^[A-Z]{3}./.test(bruto))
        return bruto;
    return bruto.slice(0, 3) + (bruto.slice(3).replace(/^0+/, '') || '0');
}
const numeroComercial = (codigo) => (VOLTA[codigo.slice(0, 3)] && /\d/.test(codigo[3] ?? '') ? VOLTA[codigo.slice(0, 3)] + codigo.slice(3) : codigo);
function lerVoos(d) {
    const portos = d.portos.map(([sigla, cidade, apelido, fuso, lat, lon]) => ({ sigla, cidade, nome: apelido || cidade, fuso, lat, lon })), porSigla = Object.fromEntries(portos.map((p) => [p.sigla, p]));
    const [ano, mes, dia] = d.base.split('-').map(Number), ZERO = Date.UTC(ano, mes - 1, dia), n = d.rota.length / 2;
    const ritmos = d.ritmos.split(' ').map((s) => { const m = new Uint8Array(53); let w = 0; for (let i = 0; i < s.length / 2; i++) {
        const v = dois(s, i), x = Math.floor(v / 53);
        for (let k = v % 53; k >= 0; k--)
            m[w++] = x;
    } return m; });
    const rotas = [];
    for (let i = 0; i < d.rotas.length / 4; i++)
        rotas.push([portos[dois(d.rotas, 2 * i)], portos[dois(d.rotas, 2 * i + 1)]]);
    const padroes = [];
    let i = 0;
    for (const [empresa, quantos] of d.empresas) {
        let num = 0;
        for (let k = 0; k < quantos; k++, i++) {
            num += dois(d.num, i);
            const [de, para] = rotas[dois(d.rota, i)];
            padroes.push({ codigo: empresa + num, de, para, sai: dois(d.sai, i), dura: dois(d.dura, i), ritmo: ritmos[dois(d.ritmo, i)] });
        }
    }
    const porCodigo = new Map();
    for (const p of padroes)
        (porCodigo.get(p.codigo) ?? porCodigo.set(p.codigo, []).get(p.codigo)).push(p);
    const fora = new Map((d.fora ?? '').split(' ').map((x) => [x.slice(0, -6), [x.slice(-6, -3), x.slice(-3)]]));
    const doCodigo = (texto) => { const c = codigoDoVoo(texto); return [...(porCodigo.get(c) ?? []), ...(/^AZU\d/.test(c) ? porCodigo.get('ACN' + c.slice(3)) ?? [] : [])]; };
    const opera = (p, x) => x >= 0 && x < 371 && (p.ritmo[Math.floor(x / 7)] >> (x % 7)) & 1;
    const voo = (p, x) => { const partida = ZERO + (x * MIN_DIA + p.sai - p.de.fuso) * MINUTO; return { codigo: p.codigo, numero: numeroComercial(p.codigo), de: p.de, para: p.para, partida, chegada: partida + p.dura * MINUTO }; };
    const diaDe = (iso) => { const [a, m, j] = iso.split('-').map(Number); return Math.round((Date.UTC(a, m - 1, j) - ZERO) / 864e5); };
    return {
        internacional: (texto) => fora.get(codigoDoVoo(texto))?.map((s) => porSigla[s]?.nome ?? d.nomesFora[s]),
        corte: d.corte, inicio: d.base, fim: d.fim, todos: d.todos, voos: d.voos, portos, porSigla, padroes: n,
        buscar: (texto, iso) => { const x = diaDe(iso); return doCodigo(texto).filter((p) => opera(p, x)).map((p) => voo(p, x)).sort((a, b) => a.partida - b.partida); },
        proximos: (texto, iso, quantos = 3) => { const v = doCodigo(texto), saida = []; for (let x = Math.max(0, diaDe(iso)); x < 371 && saida.length < quantos; x++)
            if (v.some((p) => opera(p, x)))
                saida.push(new Date(ZERO + x * 864e5).toISOString().slice(0, 10)); return saida; },
        painel: (sigla, chegadas, agora, horas) => {
            const fim = agora + horas * 60 * MINUTO, x0 = Math.floor((agora - ZERO) / 864e5) - 3, saida = [];
            for (const p of padroes) {
                if ((chegadas ? p.para : p.de).sigla !== sigla)
                    continue;
                for (let x = x0; x <= x0 + 6; x++)
                    if (opera(p, x)) {
                        const v = voo(p, x), t = chegadas ? v.chegada : v.partida;
                        if (t >= agora && t < fim)
                            saida.push(v);
                    }
            }
            return saida.sort((a, b) => (chegadas ? a.chegada - b.chegada : a.partida - b.partida) || (a.codigo < b.codigo ? -1 : a.codigo > b.codigo ? 1 : 0) || a.partida - b.partida);
        },
        doDia: (x) => { const saida = []; for (const p of padroes)
            if (opera(p, x))
                saida.push(voo(p, x)); return saida; },
        diaDoInstante: (t) => Math.floor((t - ZERO) / 864e5),
        *cada() { for (const p of padroes)
            for (let x = 0; x < 371; x++)
                if (opera(p, x))
                    yield voo(p, x); },
    };
}
const horaLocal = (t, porto) => new Date(t + porto.fuso * MINUTO).toISOString().slice(11, 16);
const diaLocal = (t, porto) => new Date(t + porto.fuso * MINUTO).toISOString().slice(0, 10);
function distancia(a, b) { const r = Math.PI / 180, h = Math.sin(((a.lat - b.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((a.lon - b.lon) * r) / 2) ** 2; return Math.round(12742 * Math.asin(Math.min(1, Math.sqrt(h)))); }
const AVIAO = 'M44 0C44-3.8 38-6 30-6L13-6L-12-41L-20-41L-9-6L-28-5L-36-16L-42-16L-38 0L-42 16L-36 16L-28 5L-9 6L-20 41L-12 41L13 6L30 6C38 6 44 3.8 44 0Z';
const mola = (x) => 1 - (1 - x) ** 3, misto = (a, b, f) => a + (b - a) * f;
function criarCeu(tela, V, mapa, cores, margens = () => [0, 0, 0, 0], janela = () => [0, 0, 0, 0]) {
    const g = tela.getContext('2d'), terra = new Path2D(mapa.d), aviao = new Path2D(AVIAO), ponto = (p) => [(p.lon - mapa.x0) * mapa.k * 10, (mapa.y0 - p.lat) * 10];
    const dias = (V.dias ??= new Map());
    let t = Date.now(), larg = 0, alt = 0, util = [0, 0, 1, 1], dpr = 1, escala = 1, foco = null, brilho = 0, cam = { x: mapa.w / 2, y: mapa.h / 2, z: 1 }, cor = cores, quantos = 0, giro = 0;
    const preparar = (v) => { if (v.a)
        return v; v.a = ponto(v.de); v.z = ponto(v.para); const dx = v.z[0] - v.a[0], dy = v.z[1] - v.a[1], s = dx >= 0 ? 1 : -1; v.m = [(v.a[0] + v.z[0]) / 2 + dy * 0.13 * s, (v.a[1] + v.z[1]) / 2 - dx * 0.13 * s]; return v; };
    const doDia = (x) => dias.get(x) ?? dias.set(x, V.doDia(x).map(preparar)).get(x);
    const noAr = (q) => { const x = V.diaDoInstante(q - 3 * 36e5), v = []; for (let i = -1; i <= 1; i++)
        for (const f of doDia(x + i))
            if (f.partida <= q && f.chegada > q)
                v.push(f); return v; };
    const onde = (v, f) => { const u = 1 - f; return [u * u * v.a[0] + 2 * u * f * v.m[0] + f * f * v.z[0], u * u * v.a[1] + 2 * u * f * v.m[1] + f * f * v.z[1], Math.atan2(2 * u * (v.m[1] - v.a[1]) + 2 * f * (v.z[1] - v.m[1]), 2 * u * (v.m[0] - v.a[0]) + 2 * f * (v.z[0] - v.m[0]))]; };
    const medir = () => { larg = tela.clientWidth; alt = tela.clientHeight; dpr = Math.min(devicePixelRatio || 1, 3); tela.width = Math.round(larg * dpr); tela.height = Math.round(alt * dpr); const [c, d, b, e] = margens(larg, alt); util = [e, c, larg - e - d, alt - c - b]; escala = Math.max(0.02, Math.min(util[2] / mapa.w, util[3] / mapa.h)); };
    const desenhar = () => {
        const e = escala * cam.z, px = 1 / e;
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.clearRect(0, 0, larg, alt);
        g.translate(util[0] + util[2] / 2, util[1] + util[3] / 2);
        g.scale(e, e);
        g.translate(-cam.x, -cam.y);
        g.lineJoin = g.lineCap = 'round';
        g.fillStyle = g.strokeStyle = cor.terra;
        g.lineWidth = 5;
        g.fill(terra);
        g.stroke(terra);
        const ar = noAr(t), resto = 1 - brilho * 0.86;
        quantos = ar.length;
        g.globalAlpha = resto;
        g.strokeStyle = cor.rota;
        g.lineWidth = Math.min(0.6, 0.8 * px);
        g.beginPath();
        for (const v of ar) {
            g.moveTo(...v.a);
            g.quadraticCurveTo(...v.m, ...v.z);
        }
        g.stroke();
        g.fillStyle = cor.aviao;
        const base = Math.max(8.2, Math.min(13, larg / 52)) * px / 88;
        for (const v of ar) {
            if (v === foco)
                continue;
            const f = (t - v.partida) / (v.chegada - v.partida), [x, y, r] = onde(v, f), k = base * (0.5 + 0.62 * Math.sqrt(Math.sin(Math.PI * Math.min(0.999, Math.max(0.001, f))))), c = Math.cos(r) * k, s = Math.sin(r) * k;
            g.save();
            g.transform(c, s, -s, c, x, y);
            g.fill(aviao);
            g.restore();
        }
        g.globalAlpha = 1;
        if (foco) {
            const v = foco, f = Math.min(1, Math.max(0, (t - v.partida) / (v.chegada - v.partida)));
            g.globalAlpha = brilho;
            g.strokeStyle = cor.foco;
            g.lineWidth = 3 * px;
            g.setLineDash([0.1 * px, 8 * px]);
            g.beginPath();
            g.moveTo(...v.a);
            g.quadraticCurveTo(...v.m, ...v.z);
            g.stroke();
            g.setLineDash([]);
            const aqui = onde(v, f);
            if (f > 0) {
                g.beginPath();
                g.moveTo(...v.a);
                for (let i = 1; i <= 24; i++) {
                    const [x, y] = onde(v, (f * i) / 24);
                    g.lineTo(x, y);
                }
                g.stroke();
            }
            for (const [p, porto] of [[v.a, v.de], [v.z, v.para]]) {
                g.beginPath();
                g.arc(...p, 6.5 * px, 0, 7);
                g.fillStyle = cor.ponta;
                g.fill();
                g.lineWidth = 3 * px;
                g.stroke();
                g.font = `800 ${17 * px}px Redonda, ui-rounded, system-ui`;
                g.fillStyle = cor.foco;
                const nome = porto.curto ?? (porto.nome.length > 15 ? porto.sigla : porto.nome), outro = p === v.a ? v.z : v.a, cima = p[1] < outro[1] || (p[1] === outro[1] && p === v.a), junto = Math.hypot(aqui[0] - p[0], aqui[1] - p[1]) < 30 * px, meio = g.measureText(nome).width / 2, x0 = cam.x - (util[0] + util[2] / 2) / e, [, jd, , je] = janela();
                g.textAlign = 'center';
                g.textBaseline = 'middle';
                g.fillText(nome, Math.min(x0 + (larg - jd - 9) / e - meio, Math.max(x0 + (je + 9) / e + meio, p[0])), p[1] + (cima ? -1 : 1) * (junto ? 34 : 22) * px);
            }
            const [x, y, r] = aqui, k = (misto(14, 34, brilho) * px) / 88, a = r + giro, c = Math.cos(a) * k, s = Math.sin(a) * k;
            g.save();
            g.transform(c, s, -s, c, x, y);
            g.strokeStyle = cor.halo;
            g.lineWidth = 15;
            g.stroke(aviao);
            g.fillStyle = cor.foco;
            g.fill(aviao);
            g.restore();
            g.globalAlpha = 1;
        }
    };
    const alvo = (v) => {
        const xs = [v.a[0], v.z[0], v.m[0]], ys = [v.a[1], v.z[1], v.m[1]], x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), [c, d, b, e] = janela(), folga = 104 / escala;
        const z = Math.min(3.4, Math.max(c + d + b + e ? 0.4 : 1, Math.min((util[2] - d - e) / escala / (x1 - x0 + folga * 0.8), (util[3] - c - b) / escala / (y1 - y0 + folga * 1.15))));
        return { x: (x0 + x1) / 2 - (e - d) / 2 / escala / z, y: (y0 + y1) / 2 - (c - b) / 2 / escala / z, z };
    };
    let quadro = 0;
    const pedir = () => { quadro ||= requestAnimationFrame(() => { quadro = 0; desenhar(); }); };
    let vez = 0;
    const animar = (ms, passo) => new Promise((ok) => { const minha = ++vez, ini = performance.now(); const anda = (agora) => { if (minha !== vez)
        return ok(false); const f = Math.min(1, (agora - ini) / ms); passo(f); desenhar(); f < 1 ? requestAnimationFrame(anda) : ok(true); }; requestAnimationFrame(anda); });
    medir();
    new ResizeObserver(() => { medir(); if (foco && brilho === 1)
        cam = alvo(foco); desenhar(); }).observe(tela);
    return {
        perto(px, py) { const e = escala * cam.z, x = (px - util[0] - util[2] / 2) / e + cam.x, y = (py - util[1] - util[3] / 2) / e + cam.y; let melhor = null, d = 26 / e; for (const v of noAr(t)) {
            const [a, b] = onde(v, (t - v.partida) / (v.chegada - v.partida)), k = Math.hypot(a - x, b - y);
            if (k < d) {
                d = k;
                melhor = v;
            }
        } return melhor; },
        get quantos() { return quantos; }, get hora() { return t; }, desenhar, contar: (q) => noAr(q).length, noAr,
        ir(q) { t = q; pedir(); },
        correr: (de, ate, ms, aviso, reto) => animar(ms, (f) => { t = misto(de, ate, reto ? f : mola(f)); aviso?.(t); }), parar() { vez++; },
        focar(v, ms = 1100) {
            const de = { ...cam }, b0 = brilho;
            if (v)
                foco = preparar(v);
            const passo = (f) => { const ate = v ? alvo(v) : { x: mapa.w / 2, y: mapa.h / 2, z: 1 }, s = f * f * (3 - 2 * f); cam = { x: misto(de.x, ate.x, s), y: misto(de.y, ate.y, s), z: Math.exp(misto(Math.log(de.z), Math.log(ate.z), s)) }; brilho = misto(b0, v ? 1 : 0, s); };
            return animar(ms || 1, passo).then((ok) => { if (ok && !v)
                foco = null; });
        },
        pintar(novas) { cor = novas; pedir(); }, reajustar() { if (foco && brilho === 1) {
            cam = alvo(foco);
            pedir();
        } },
    };
}
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], calmo = matchMedia('(prefers-reduced-motion: reduce)').matches, MIN = 6e4, HORA = 36e5, DIA = 864e5;
const espera = (ms) => new Promise((r) => setTimeout(r, ms)), no = (tag, classe, ...filhos) => { const e = document.createElement(tag); if (classe)
    e.className = classe; e.append(...filhos); return e; }, botao = (classe, texto, faz) => { const b = no('button', classe, texto); b.type = 'button'; b.addEventListener('click', () => faz(b)); return b; };
const icone = (n) => { const N = 'http://www.w3.org/2000/svg', s = document.createElementNS(N, 'svg'), u = document.createElementNS(N, 'use'); s.setAttribute('class', 'i'); s.setAttribute('aria-hidden', 'true'); u.setAttribute('href', '#i-' + n); s.append(u); return s; };
const aoVer = (alvo, faz, parte = 0.4) => { const o = new IntersectionObserver((v) => { if (v.some((x) => x.isIntersecting)) {
    o.disconnect();
    faz();
} }, { threshold: parte }); o.observe(alvo); };
const visivel = (alvo, muda) => new IntersectionObserver((v) => muda(v.at(-1).isIntersecting)).observe(alvo), escrever = (chave, texto) => { const e = $(`[data-v="${chave}"]`); if (e.textContent !== texto)
    e.textContent = texto; }, suave = calmo ? 'auto' : 'smooth', largo = matchMedia('(min-width:980px)');
const parado = $('.mapa-parado'), mapa = { d: $('path', parado).getAttribute('d'), w: +parado.dataset.w, h: +parado.dataset.h, k: +parado.dataset.k, x0: +parado.dataset.x0, y0: +parado.dataset.y0 };
const V = lerVoos(await fetch(parado.dataset.voos).then((r) => (r.ok ? r.json() : Promise.reject(new Error('voos ' + r.status)))));
document.documentElement.classList.add('vivo');
const FIM = Date.parse(V.fim + 'T00:00:00Z') - 3 * DIA, INICIO = Date.parse(V.inicio + 'T00:00:00Z') + 2 * DIA, SALTO = ((real) => { let t = real; while (t > FIM)
    t -= 364 * DIA; while (t < INICIO)
    t += 364 * DIA; return real - t; })(Date.now()), agora = () => Date.now() - SALTO;
const brasilia = { fuso: -180 }, longe = new Date().getTimezoneOffset() !== 180, hoje = () => diaLocal(agora(), brasilia), maisDias = (iso, n) => new Date(Date.parse(iso + 'T12:00:00Z') + n * DIA).toISOString().slice(0, 10), comercial = (v) => /^(LA|G3|AD|ABJ)\d/.test(v.numero);
const formato = (o) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', ...o }), semana = formato({ weekday: 'short' }), mesCurto = formato({ month: 'short' }), longo = formato({ weekday: 'long' }), doisD = (n) => String(n).padStart(2, '0'), local = (t, p) => new Date(t + SALTO + p.fuso * MIN), diaDaSemana = (d) => longo.format(d).replace('-feira', '');
const diaBilhete = (t, p) => { const d = local(t, p); return `${semana.format(d)}, ${doisD(d.getUTCDate())} ${mesCurto.format(d)} ${d.getUTCFullYear()}`; };
const daMadrugada = (t, p) => horaLocal(t, p) < '05' && horaLocal(agora(), p) >= '05' && diaLocal(t, p) === maisDias(diaLocal(agora(), p), 1), quando = (t, p) => { const iso = diaLocal(t, p), la = diaLocal(agora(), p); if (iso === la)
    return 'hoje'; if (daMadrugada(t, p))
    return 'nesta madrugada'; if (iso === maisDias(la, 1))
    return 'amanhã'; const d = local(t, p); return `${diaDaSemana(d)}, ${d.getUTCDate()} ${mesCurto.format(d)}`; }, semPonto = (s) => s.replace(/\.$/, '');
const virada = (t, p) => { const d = local(t, p); return d.getUTCHours() < 5 ? ` Atenção: é na virada de ${diaDaSemana(new Date(+d - DIA))} para ${diaDaSemana(d)}.` : ''; };
const crase = (h) => (h < '02' ? 'à' : 'às'), as = (h) => `${crase(h)} ${h}`;
const duracao = (min) => (min < 60 ? `${min}\u00a0min` : `${Math.floor(min / 60)}\u00a0h${min % 60 ? '\u00a0' + doisD(min % 60) : ''}`);
const fusos = (v) => { const dif = (v.para.fuso - v.de.fuso) / 60, n = Math.abs(dif); return !dif ? (v.de.fuso === brasilia.fuso ? '' : ' As horas são as de lá.') : ` ${v.para.cidade} está ${n === 1 ? '1 hora' : `${n} horas`} ${dif > 0 ? 'à frente' : 'atrás'}: são ${duracao((v.chegada - v.partida) / MIN)} de voo.`; };
const contagem = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600); return h >= 24 ? `${Math.floor(h / 24)} d ${h % 24} h ${Math.floor(s / 60) % 60} min` : [h, Math.floor(s / 60) % 60, s % 60].map(doisD).join(':'); };
const emPalavras = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)), m = Math.floor(s / 60), h = Math.floor(m / 60); return h >= 24 ? `${Math.floor(h / 24)} d ${h % 24} h` : h ? `${h} h ${doisD(m % 60)} min` : `${m} min ${doisD(s % 60)} s`; };
const falta = (ms) => { const m = Math.max(1, Math.floor(Math.ceil(ms / 1000) / 60)), h = Math.floor(m / 60), d = Math.floor(h / 24); return d ? `${d === 1 ? 'Falta 1\u00a0dia' : `Faltam ${d}\u00a0dias`}${h % 24 ? ` e ${h % 24}\u00a0h` : ''}` : h ? `Falta${h > 1 ? 'm' : ''} ${h}\u00a0h${m % 60 ? `\u00a0${m % 60}\u00a0min` : ''}` : m === 1 ? 'Falta 1\u00a0minuto' : `Faltam ${m}\u00a0minutos`; };
const EXEMPLO = { portao: '12', assento: '8A' }, viagem = { voo: null, portao: EXEMPLO.portao, assento: EXEMPLO.assento, atraso: 0, buscar: false, dela: false, recebido: false, digitado: false }, ouvintes = [];
const mudar = (x) => { Object.assign(viagem, x); ouvintes.forEach((f) => f(viagem)); };
const sorteio = (sigla, chega, de, horas, gosto) => { for (const h of [horas, horas * 3, 14]) {
    const v = V.painel(sigla, chega, de, h).filter(comercial), b = v.find((x) => gosto.includes((chega ? x.de : x.para).sigla)) ?? v[0];
    if (b)
        return b;
} return null; };
const MOTIVA = 'https://aeroportos.motiva.com.br/', PAINEL = { GRU: 'https://www.gru.com.br/pt/passageiro/voos/chegadas-e-partidas', BSB: 'https://www.bsb.aero/passageiros/voos-online', GIG: 'https://www.riogaleao.com/passageiros/voos/painel-de-voos/', SDU: 'https://voosonlinecore.infraero.gov.br/', VCP: 'https://www.viracopos.com/pt_br/passageiro/painel-de-voos.htm', CNF: 'https://www.bh-airport.com.br/pt-BR/find-your-flight', SSA: 'https://www.salvador-airport.com.br/index.php/pt-br/partidas-e-chegadas', POA: 'https://portoalegre-airport.com.br/pt/painel-de-voos', FLN: 'https://floripa-airport.com/painel-de-voos', FOR: 'https://fortaleza-airport.com.br/pt/painel-de-voos', BEL: 'https://www.aeroportodebelem.com.br/painel-de-voos/', MAO: 'https://www.airport-manaus.com.br/pt-br/partidas-e-chegadas', NAT: 'https://natal-airport.com/painel-de-voos', CWB: MOTIVA + 'curitiba-pr/voos/', GYN: MOTIVA + 'goiania-go/voos/', NVT: MOTIVA + 'navegantes-sc/voos/', IGU: MOTIVA + 'foz-do-iguacu-pr/voos/', SLZ: MOTIVA + 'sao-luis-ma/voos/', IMP: MOTIVA + 'imperatriz-ma/voos/' };
const DA_AENA = ['CGH', 'REC', 'MCZ', 'JPA', 'AJU'], VAZIO = ['SSA'], SEM_PORTAO = ['GIG', 'VCP', 'BEL', 'MAO'];
const daCompanhia = (v) => { const d = local(v.partida, v.de), base = { em: 'na', nome: 'página da companhia', portao: true }; return v.numero.startsWith('LA') ? { ...base, url: `https://www.latamairlines.com/br/pt/flight-status/search/${d.toISOString().slice(0, 10)}/${v.numero}/`, direto: true } : v.numero.startsWith('G3') ? { ...base, url: 'https://b2c.voegol.com.br/status-de-voo/', data: `${doisD(d.getUTCDate())}/${doisD(d.getUTCMonth() + 1)}` } : null; };
const conferir = (v, chega) => { const p = chega ? v.para : v.de, painel = PAINEL[p.sigla] && { url: PAINEL[p.sigla], em: 'no', nome: `painel oficial ${{ GIG: 'do', SDU: 'do' }[p.sigla] ?? 'de'} ${p.nome}`, portao: chega || !SEM_PORTAO.includes(p.sigla), letras: ['POA', 'FOR'].includes(p.sigla), chegadas: chega }, cia = daCompanhia(v); return cia?.direto || VAZIO.includes(p.sigla) ? cia : painel && !painel.portao ? cia || painel : painel || cia || (DA_AENA.includes(p.sigla) ? { url: 'https://www.aenabrasil.com.br/', em: 'no', nome: 'site da Aena' } : null); };
const segunda = (v, o) => (o.em === 'no' ? daCompanhia(v) : null), fazLa = (v, o) => { const n = o.letras ? v.numero : v.codigo.replace(/^\D+/, ''); return o.direto ? 'abre direto neste voo' : o.data ? `ponha ${n} e a data, ${o.data}` : o.chegadas ? `toque em Chegadas e procure por ${n}` : `procure por ${n}`; };
const procure = (v, o) => (o.direto ? ' Abre direto neste voo.' : ` Lá, ${fazLa(v, o)}.`), artigo = (o) => (o.em === 'na' ? 'a' : 'o');
const eloDe = (o) => { const a = no('a', '', o.nome); a.href = o.url; a.target = '_blank'; a.rel = 'noopener'; return a; };
const lugar = (p) => (p.sigla === 'GRU' ? 'São Paulo (Guarulhos)' : p.cidade.includes(p.nome) ? p.cidade : `${p.cidade} (${p.nome})`);
const virar = (pal, novo, ms = 130) => {
    const velho = pal.dataset.c;
    if (velho === novo)
        return;
    pal.dataset.c = novo;
    const [a, b, c, d] = pal.children, pôr = (e, x) => { e.firstChild.textContent = x; };
    if (calmo || !ms)
        return [a, b, c, d].forEach((e) => pôr(e, novo));
    pôr(a, novo);
    pôr(c, velho ?? ' ');
    pôr(b, velho ?? ' ');
    pôr(d, novo);
    c.animate([{ transform: 'rotateX(0)' }, { transform: 'rotateX(-89deg)', opacity: 1, offset: 0.98 }, { transform: 'rotateX(-90deg)', opacity: 0 }], { duration: ms, easing: 'ease-in', fill: 'both' });
    d.animate([{ transform: 'rotateX(90deg)', opacity: 0 }, { transform: 'rotateX(89deg)', opacity: 1, offset: 0.02 }, { transform: 'rotateX(0)', opacity: 1 }], { duration: ms * 1.2, delay: ms, easing: 'ease-out', fill: 'both' });
};
const plaquinha = () => { const e = no('span', 'pal'); for (const x of 'abcd')
    e.append(no('i', x, no('span'))); return e; };
const marcar = (onde, n, ms) => { const s = String(n); if (onde.children.length !== s.length)
    onde.replaceChildren(...[...s].map(plaquinha)); [...onde.children].forEach((p, i) => virar(p, s[i], ms)); }, placar = $('#placar');
const SOL = { terra: '#ffe37a', rota: 'rgba(18,19,16,.17)', aviao: '#121310', foco: '#121310', ponta: '#fff', halo: '#fff' }, NOITE = { terra: '#23326f', rota: 'rgba(255,213,43,.13)', aviao: '#ffd52b', foco: '#ffd52b', ponta: '#111a40', halo: '#111a40' };
let janela = [0, 0, 0, 0];
const abertura = $('.abertura'), telaCeu = $('#ceu'), ceu = criarCeu(telaCeu, V, mapa, SOL, undefined, () => janela), relogio = $('#relogio'), hora = $('#hora'), voltarAgora = $('#voltar-agora'), diaTodo = $('#dia-todo'), minutoDoDia = (t) => (((Math.floor(t / MIN) - 180) % 1440) + 1440) % 1440;
let aoVivo = true, naTela = true, contado = 0, pronto = false, roda = !calmo;
const lerCeu = (t, ms) => { const n = ceu.contar(t); if (n !== contado) {
    contado = n;
    marcar(placar, n, ms);
} $('#t-avioes').textContent = n === 1 ? 'avião' : 'aviões'; const h = horaLocal(t, brasilia), lugar = longe ? ' em\u00a0Brasília' : ''; hora.textContent = (aoVivo ? `Agora, ${h}` : as(h).replace(/^./, (c) => c.toUpperCase())) + lugar; relogio.setAttribute('aria-valuetext', h + lugar); anoitecer(t); };
const anoitecer = (t) => { const m = minutoDoDia(t), n = !aoVivo && (m >= 1110 || m < 330); if (n !== abertura.classList.contains('anoitece')) {
    abertura.classList.toggle('anoitece', n);
    ceu.pintar(n ? NOITE : SOL);
} }, mostrarAgora = () => { voltarAgora.hidden = aoVivo; diaTodo.hidden = !aoVivo || calmo; };
const seu = $('#t-seu'), um = $('#t-um'), VERSOS = ['traz a filha.', 'traz a vó.', 'leva você.', 'traz o filho.', 'é o seu.'];
const anunciar = () => { $('#t-lido').textContent = `${viagem.recebido ? '' : `${contado} aviões no ar. `}${um.textContent} ${roda || !viagem.dela ? 'é o seu.' : seu.dataset.fim ?? seu.textContent}`; telaCeu.setAttribute('aria-label', `Mapa do Brasil com ${contado} voos domésticos no ar, pelo horário previsto`); };
const caber = () => { seu.style.fontSize = ''; const h = seu.closest('h1').getBoundingClientRect(), c = $('#achado'), livre = largo.matches && !c.hidden ? c.getBoundingClientRect().left - h.left - 26 : largo.matches ? h.width * 1.3 : h.width, r = document.createRange(); r.selectNodeContents(seu); const w = r.getBoundingClientRect().width; if (w > livre)
    seu.style.fontSize = `${Math.floor((livre / w) * 1000) / 1000}em`; };
addEventListener('resize', caber);
const verso = async (x) => { seu.dataset.fim = x; if (seu.textContent === x)
    return; if (!calmo)
    await seu.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(-.3em) scaleY(.2)', opacity: 0 }], { duration: 170, easing: 'ease-in' }).finished; seu.textContent = seu.dataset.fim; caber(); if (!calmo)
    seu.animate([{ transform: 'translateY(.34em) scaleY(.2)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 320, easing: 'cubic-bezier(.3,1.5,.5,1)' }); };
const situar = () => { const t = agora(); relogio.value = String(Math.floor(minutoDoDia(t) / 5) * 5); lerCeu(t, 130); ceu.ir(t); };
let passando = false;
const parar = () => { if (passando) {
    passando = false;
    ceu.parar();
} }, meiaNoite = () => { const t = agora(); return t - minutoDoDia(t) * MIN - (t % MIN); };
relogio.addEventListener('input', () => { parar(); aoVivo = false; mostrarAgora(); const q = meiaNoite() + relogio.value * MIN; lerCeu(q, 70); ceu.ir(q); });
relogio.addEventListener('change', anunciar);
const paraAgora = async () => { parar(); aoVivo = true; mostrarAgora(); if (!calmo)
    await ceu.correr(ceu.hora, agora(), 900, (t) => { lerCeu(t, 60); relogio.value = String(minutoDoDia(t)); }); if (aoVivo) {
    situar();
    anunciar();
} };
voltarAgora.addEventListener('click', () => { relogio.focus({ preventScroll: true }); paraAgora(); });
diaTodo.addEventListener('click', async () => { roda = false; aoVivo = false; passando = true; mostrarAgora(); voltarAgora.focus({ preventScroll: true }); let ult = 0; const ini = meiaNoite(); await verso('é o seu.'); const fim = await ceu.correr(ini, ini + DIA - MIN, 12000, (q) => { const x = performance.now(); if (x - ult > 95) {
    ult = x;
    lerCeu(q, 45);
    relogio.value = String(minutoDoDia(q));
} }, true); if (!fim || !passando)
    return; passando = false; await espera(700); if (!aoVivo && !viagem.dela)
    paraAgora(); });
mostrarAgora();
visivel(abertura, (v) => { naTela = v; });
setInterval(() => { if (naTela && aoVivo && pronto && !document.hidden)
    situar(); }, 5000);
telaCeu.addEventListener('click', (e) => { if (viagem.dela)
    return; const q = telaCeu.getBoundingClientRect(), v = ceu.perto(e.clientX - q.left, e.clientY - q.top); if (v)
    escolher(v, V.buscar(v.numero, diaLocal(v.partida, v.de)).filter((x) => x.chegada > agora()), true); });
(async () => {
    const t = agora();
    await Promise.race([document.fonts.load('800 60px Redonda'), espera(1500)]);
    let ult = 0;
    if (roda)
        await ceu.correr(t - 5 * HORA, t, 2600, (q) => { const x = performance.now(); if (x - ult > 95) {
            ult = x;
            lerCeu(q, 45);
            relogio.value = String(minutoDoDia(q));
        } });
    pronto = true;
    situar();
    anunciar();
    for (let i = 0; roda && i < 5; i++) {
        await espera(i ? 2500 : 2000);
        while (roda && (!naTela || document.hidden))
            await espera(600);
        if (roda)
            await verso(VERSOS[i]);
    }
    roda = false;
})();
const busca = $('#busca'), numero = $('#numero'), diz = $('#busca-diz'), ajuda = $('p', diz), achado = $('#achado'), dias = $('#dias'), trechos = $('#trechos'), pista = $('#pista'), oBilhete = $('#o-bilhete');
const semAcento = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();
const proximos = (texto, desde, quantos, de, qualquer) => { const saida = []; for (const iso of V.proximos(texto, maisDias(desde, -1), quantos + 3)) {
    const v = V.buscar(texto, iso).filter((x) => x.chegada > agora() && (desde === hoje() || diaLocal(x.partida, x.de) >= desde));
    const x = de ? v.find((k) => k.de === de) ?? (qualquer ? v[0] : null) : v[0];
    if (x)
        saida.push([x, v]);
    if (saida.length === quantos)
        break;
} return saida; };
const saida = () => viagem.voo.partida + viagem.atraso * MIN, chegadaDita = () => viagem.voo.chegada + viagem.atraso * MIN;
const quandoVai = (verbo, t, p) => { const iso = diaLocal(t, p), la = diaLocal(agora(), p); return `${verbo} ${iso === la || daMadrugada(t, p) ? as(horaLocal(t, p)) : iso === maisDias(la, 1) ? 'amanhã' : t - agora() < 6 * DIA ? diaDaSemana(local(t, p)) : `dia ${local(t, p).getUTCDate()}`}.`; };
const titular = () => { const v = viagem.voo; if (!viagem.dela) {
    um.textContent = 'Um';
    verso('é o seu.');
}
else if (viagem.recebido) {
    um.textContent = 'Este voo';
    verso(chegadaDita() <= agora() ? 'já pousou?' : quandoVai('pousa', chegadaDita(), v.para));
}
else if (saida() <= agora()) {
    um.textContent = 'Este';
    verso(chegadaDita() <= agora() ? 'já pousou?' : 'é o seu.');
}
else {
    um.textContent = 'O seu';
    verso(quandoVai('sai', saida(), v.de));
} anunciar(); };
const situacao = (v) => { const t = agora(), p = saida(), c = chegadaDita(); return c <= t ? 'Pelo horário previsto, já pousou.' : p <= t ? `${viagem.atraso ? 'Com esse atraso' : 'Se saiu na hora'}, ${falta(c - t).replace('F', 'f')} para pousar.${fusos(v)}` : `${viagem.buscar ? `${falta(c - t)} para pousar` : `${falta(p - t)} para sair`}.${viagem.buscar ? virada(c, v.para) : virada(p, v.de)}${fusos(v)}`; };
const noDia = () => { const v = viagem.voo; return saida() - agora() < 12 * HORA || diaLocal(saida(), v.de) === diaLocal(agora(), v.de); }, trocarSe = (e, chave, ...filhos) => { if (e.dataset.chave === chave)
    return; e.dataset.chave = chave; e.replaceChildren(...filhos); };
const pintarCerto = () => { const v = viagem.voo, o = conferir(v, esperando()), e = $('#a-certo'), d = noDia(), s = o && segunda(v, o), marcada = saida() > agora() ? 'Hora marcada. ' : ''; if (viagem.atraso)
    trocarSe(e, 'a' + viagem.atraso + viagem.recebido, viagem.recebido ? `Já com ${duracao(viagem.atraso)} de atraso, segundo quem mandou.` : `Já com os ${duracao(viagem.atraso)} de atraso que você informou.`);
else if (o)
    trocarSe(e, o.url + d + marcada, ...(d ? [`${marcada}Atrasou ou foi cancelado? Veja ${o.em} `, eloDe(o), `: ${fazLa(v, o)}.`, ...(s ? [' Ou na ', eloDe(s), `: ${fazLa(v, s)}.`] : [])] : [`Hora marcada. No dia, ${artigo(o)} ${o.nome} diz se atrasou ou foi cancelado.`]));
else
    trocarSe(e, 'nada', 'Hora marcada. Se atrasou ou foi cancelado, só a companhia sabe.'); };
const pintarAchado = () => { const v = viagem.voo; if (!viagem.dela || achado.hidden)
    return; escrever('a-num', v.numero); escrever('a-rota', `${lugar(v.de)} → ${lugar(v.para)}`); escrever('a-dia', `Sai ${quando(saida(), v.de)}`); escrever('a-dia-pousa', diaLocal(chegadaDita(), v.para) === diaLocal(saida(), v.de) ? 'Pousa' : `Pousa ${quando(chegadaDita(), v.para)}`); escrever('a-sai', horaLocal(saida(), v.de)); escrever('a-pousa', horaLocal(chegadaDita(), v.para)); escrever('a-diz', situacao(v)); $('#achado .botao').textContent = viagem.buscar ? 'Ver quanto falta' : 'Ver o bilhete'; pintarCerto(); };
ouvintes.push(() => { if (viagem.dela && !achado.hidden) {
    titular();
    pintarAchado();
} $('#noite-hoje').hidden = !viagem.dela || chegadaDita() <= agora(); for (const e of $$('#portao .aviso,#portao .aviso-antes'))
    e.hidden = viagem.dela && saida() - 45 * MIN <= agora(); for (const e of [$('#aviso'), $('#aviso').previousElementSibling])
    e.hidden = viagem.dela && chegadaDita() - 15 * MIN <= agora(); $('#noite-abre').hidden = viagem.buscar; abertura.classList.toggle('recebido', viagem.recebido); for (const s of ['#portao', '#picote-placa', '#passaporte', '#picote-passaporte'])
    $(s).hidden = viagem.buscar; for (const s of ['#painel', '#picote-painel'])
    $(s).hidden = viagem.digitado && !querPainel; for (const s of ['#atraso', '#picote-atraso'])
    $(s).hidden = viagem.dela && !noDia(); });
let querPainel = /^#(painel|achar-voo)$/.test(location.hash);
document.addEventListener('click', (e) => { if (!e.target.closest?.('a[href="#painel"],a[href="#achar-voo"],#painel'))
    return; querPainel = true; for (const s of ['#painel', '#picote-painel'])
    $(s).hidden = false; }, true);
const emoldurar = () => { const perto = !achado.hidden && largo.matches; if (!perto) {
    janela = [0, 0, 0, 0];
    return;
} const m = telaCeu.getBoundingClientRect(), c = achado.getBoundingClientRect(), v = [26, Math.round(m.right - c.right), Math.round(Math.max(0, m.bottom - c.top)), Math.round(c.left - m.left)]; janela = v; for (const [k, x] of [['--dir', v[1]], ['--esq', v[3]], ['--acima', c.top - m.top - 26]])
    abertura.style.setProperty(k, x + 'px'); };
const remoldurar = () => { emoldurar(); ceu.reajustar(); };
new ResizeObserver(remoldurar).observe(achado);
achado.addEventListener('animationend', remoldurar);
addEventListener('resize', remoldurar);
const mostrarAchado = () => { const q = achado.getBoundingClientRect(), sobra = q.bottom - innerHeight + 20; if (q.top >= 56 && sobra <= 0)
    return; const paradas = [$('.abre', abertura), busca, achado].filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect().top - 60); scrollBy({ top: largo.matches ? (q.top < 56 ? q.top - 64 : Math.min(q.top - 64, sobra)) : paradas.find((y) => y >= sobra) ?? paradas.at(-1), behavior: suave }); };
const escolher = (v, doDia = [v], doMapa = false) => {
    roda = false;
    const novo = !viagem.dela || viagem.voo.numero !== v.numero || viagem.voo.partida !== v.partida;
    if (novo)
        feito.remove();
    mudar({ voo: v, dela: true, recebido: false, ...(novo ? { ...anotado(v), digitado: !doMapa } : {}) });
    achado.hidden = false;
    pista.hidden = true;
    abertura.classList.add('perto');
    armar();
    titular();
    pintarAchado();
    pintarDias(v, doDia);
    parar();
    aoVivo = true;
    mostrarAgora();
    situar();
    emoldurar();
    ceu.focar(v, calmo ? 0 : 1200);
    if (doMapa) {
        numero.value = v.numero;
        mostrarAchado();
    }
};
const pintarDias = (v, doDia) => {
    const comFoco = dias.contains(document.activeElement) || trechos.contains(document.activeElement);
    dias.dataset.hoje = hoje();
    const la = diaLocal(agora(), v.de), opcoes = proximos(v.numero, hoje(), 5, v.de, true).map(([x]) => x);
    for (const k of [acabou(v), v])
        if (k && !opcoes.some((x) => x.partida === k.partida))
            opcoes.splice(4, 1, k);
    opcoes.sort((a, b) => a.partida - b.partida);
    $$('button', dias).forEach((b) => b.remove());
    dataEscolhida.value = diaLocal(v.partida, v.de);
    outro.before(...opcoes.map((x) => { const d = local(x.partida, x.de), iso = diaLocal(x.partida, x.de), b = botao('', '', () => escolher(x, V.buscar(x.numero, iso))); b.append(no('span', '', iso === la ? 'hoje' : daMadrugada(x.partida, x.de) ? 'madrugada' : iso === maisDias(la, 1) ? 'amanhã' : `${semana.format(d)} ${d.getUTCDate()}${d.getUTCMonth() === local(agora(), x.de).getUTCMonth() ? '' : '/' + (d.getUTCMonth() + 1)}`), no('b', '', horaLocal(x.partida, x.de)), ...(x.de !== v.de ? [no('small', '', `de ${x.de.curto ?? x.de.nome}`)] : x.para !== v.para ? [no('small', '', `para ${x.para.curto ?? x.para.nome}`)] : [])); b.setAttribute('aria-pressed', String(x.partida === v.partida)); return b; }));
    $('#dias-diz').textContent = opcoes.some((x) => x.de !== v.de || x.para !== v.para) ? 'Que dia é o seu? Este número muda de cidade conforme o dia.' : 'Que dia é o seu?';
    trechos.hidden = doDia.length < 2;
    trechos.replaceChildren(...(doDia.length < 2 ? [] : doDia.map((x) => { const b = botao('', `${x.de.nome} → ${x.para.nome}`, () => escolher(x, doDia)); b.setAttribute('aria-pressed', String(x.de === v.de)); return b; })));
    if (comFoco && document.activeElement === document.body)
        $('[aria-pressed=true]', dias)?.focus({ preventScroll: true });
};
const virouODia = () => { if (document.hidden || !viagem.dela || dias.dataset.hoje === hoje())
    return; const v = viagem.voo; dataEscolhida.min = hoje(); pintarDias(v, V.buscar(v.numero, diaLocal(v.partida, v.de))); if (!viagem.recebido)
    responder(frase('Achei.')); };
document.addEventListener('visibilitychange', virouODia);
const dataEscolhida = no('input'), outro = no('label', 'outro-dia', no('span', '', 'outro'), no('b', '', 'dia'), dataEscolhida);
dataEscolhida.type = 'date';
dataEscolhida.min = hoje();
dataEscolhida.max = V.fim;
dataEscolhida.setAttribute('aria-label', 'Escolher outro dia');
dias.append(outro);
outro.hidden = SALTO !== 0;
dataEscolhida.addEventListener('change', () => { const v = viagem.voo, iso = dataEscolhida.value; if (!iso || iso < hoje() || iso === diaLocal(v.partida, v.de))
    return; const r = V.buscar(v.numero, iso).filter((x) => x.chegada > agora()), x = r.find((k) => k.de === v.de) ?? r[0]; if (x) {
    escolher(x, r);
    return responder(frase('Achei.'));
} const [p] = proximos(v.numero, iso, 1, v.de, true), pedido = new Date(iso + 'T12:00:00Z'), pousou = V.buscar(v.numero, iso).length > 0; if (p) {
    escolher(...p);
    responder(frase(`${pousou ? `O de ${pedido.getUTCDate()} ${mesCurto.format(pedido)} já devia ter pousado.` : `${pedido.getUTCDate()} ${mesCurto.format(pedido)} ele não voa.`} O próximo é ${semPonto(quando(p[0].partida, p[0].de))}.`));
}
else {
    dataEscolhida.value = diaLocal(v.partida, v.de);
    responder(frase(`O ${v.numero} não aparece na programação de ${pedido.getUTCDate()} ${mesCurto.format(pedido)} ${pedido.getUTCFullYear()} em diante.`));
} });
dataEscolhida.addEventListener('click', () => { try {
    if (largo.matches)
        dataEscolhida.showPicker?.();
}
catch { } });
const limpar = (foco) => { if (viagem.dela) {
    feito.remove();
    mudar({ dela: false, recebido: false, digitado: false, voo: padrao(), atraso: 0, portao: EXEMPLO.portao, assento: EXEMPLO.assento });
    ceu.focar(null, calmo ? 0 : 900);
} achado.hidden = true; pista.hidden = false; abertura.classList.remove('perto'); titular(); if (foco) {
    numero.value = '';
    numero.focus();
    responder(ajuda);
} };
$('#ceu-todo').addEventListener('click', () => { if (viagem.digitado)
    guardar(null); limpar(true); porBuscar(false); });
const responder = (...x) => diz.replaceChildren(...x), frase = (...x) => no('p', '', ...x), aoPainel = (texto, sigla, cidade) => { const a = no('a', '', texto); a.href = '#achar-voo'; if (sigla)
    a.addEventListener('click', () => abrirPainel(sigla, cidade)); return a; };
const APELIDO = { 'SAO PAULO': 'GRU CGH', SP: 'GRU CGH', SAMPA: 'GRU CGH', RIO: 'GIG SDU', BH: 'CNF', FLORIPA: 'FLN', FOZ: 'IGU' };
const exatos = (t) => (APELIDO[t] ? APELIDO[t].split(' ').map((s) => V.porSigla[s]) : V.portos.filter((x) => [x.cidade, x.nome, x.sigla].some((y) => semAcento(y) === t))), aeroportos = (t) => { const v = exatos(t); return v.length || t.length < 4 ? v : V.portos.filter((x) => [x.cidade, x.nome].some((k) => semAcento(k).startsWith(t))); };
const rotaDe = (t) => { const p = t.replace(/^DE /, '').split(' ').filter((x) => !/^(PARA|PRA|ATE)$/.test(x)); for (let i = 1; i < p.length; i++) {
    const a = exatos(p.slice(0, i).join(' ')), b = exatos(p.slice(i).join(' '));
    if (a.length && b.length)
        return a.flatMap((x) => { const saem = V.painel(x.sigla, false, agora(), 24).filter(comercial); return b.map((y) => [x, y, saem.filter((v) => v.para === y).length]); }).sort((x, y) => y[2] - x[2])[0];
} return null; };
const acabou = (prox) => { const t = agora(); return [maisDias(hoje(), -1), hoje()].flatMap((d) => V.buscar(prox.numero, d)).filter((x) => x.de === prox.de && x.chegada <= t && t - x.chegada < 3 * HORA && prox.partida - x.chegada > 6 * HORA).at(-1); };
const medirCampo = () => { numero.style.fontSize = ''; if (numero.scrollWidth > numero.clientWidth)
    numero.style.fontSize = `${Math.max(16, Math.floor(parseFloat(getComputedStyle(numero).fontSize) * (numero.clientWidth / numero.scrollWidth) * 0.97))}px`; };
numero.addEventListener('input', medirCampo);
const EMPRESAS = { LATAM: 'LA', TAM: 'LA', GOL: 'G3', AZUL: 'AD' };
const achar = (texto) => {
    const t = semAcento(texto).replace(/\b(VOO|NUMERO|N)\b/g, ' ').replace(/[^A-Z0-9]+/g, ' ').trim(), junto = t.replace(/ /g, ''), m = junto.match(/^(LATAM|TAM|GOL|AZUL)(\d{1,4})$/), codigo = m ? EMPRESAS[m[1]] + m[2] : junto;
    if (!junto) {
        responder(ajuda);
        numero.focus();
        return;
    }
    if (!/\d/.test(junto)) {
        limpar();
        numero.select();
        const [a, b, n] = (!exatos(t).length && rotaDe(t)) || [];
        if (a)
            return responder(n ? frase(`${a.nome} → ${b.nome}? `, aoPainel(n === 1 ? 'Veja o próximo voo' : `Veja os próximos ${n} voos`, a.sigla, b.sigla), '.') : frase(`Não há voo direto de ${a.nome} para ${b.nome} nas próximas 24 horas. `, aoPainel('Veja quem sai de lá', a.sigla), '.'));
        const p = aeroportos(t).slice(0, 4);
        return responder(p.length === 1 ? frase(`${p[0].cidade}? `, aoPainel('Veja quem sai e quem chega lá', p[0].sigla), '.') : p.length ? frase('Qual aeroporto? ', ...p.flatMap((x, k) => [k ? ' · ' : '', aoPainel(x.nome, x.sigla)])) : EMPRESAS[junto] ? frase('Falta o número, que vem depois das letras. ', aoPainel('Não sei o número')) : frase('Isso parece o código da reserva. O número do voo tem algarismos, como LA3000. ', aoPainel('Não sei o número')));
    }
    const algarismos = junto.match(/(\d{1,4})$/)?.[1], tentar = (x) => x.map((k) => proximos(k, hoje(), 1)[0]).filter(Boolean);
    let r = /^\d+$/.test(codigo) ? tentar(['LA', 'G3', 'AD'].map((x) => x + codigo)) : tentar([codigo]), outro = false;
    if (!r.length && algarismos && !/^\d+$/.test(codigo)) {
        r = tentar(['LA', 'G3', 'AD'].map((x) => x + algarismos));
        outro = r.length > 0;
    }
    if (r.length === 1 && !outro) {
        const [v, doDia] = r[0], foi = acabou(v);
        numero.value = v.numero;
        numero.blur();
        responder(frase(foi ? `O de ${diaLocal(foi.partida, foi.de) === diaLocal(agora(), foi.de) ? 'hoje' : 'ontem'} já devia ter pousado, ${as(horaLocal(foi.chegada, foi.para))}. Se o seu é outro, escolha o dia.` : 'Achei.'));
        escolher(foi ?? v, foi ? [foi] : doDia);
        setTimeout(mostrarAchado, 420);
        return;
    }
    limpar();
    if (!r.length) {
        const k = [codigo, ...['LA', 'G3', 'AD'].map((x) => x + codigo)].find((x) => V.internacional(x)), fora = k && V.internacional(k), elo = no('a', '', 'Quero o app');
        elo.href = '#aviso-me';
        return responder(fora ? frase(`O ${k} vai de ${fora[0]} a ${fora[1]}. Voo internacional está no app; aqui, só os domésticos. `, elo, '.') : frase(`Não achei o ${codigo}. Confira o número no cartão de embarque ou `, aoPainel('procure pelo aeroporto'), '.'));
    }
    responder(frase(outro ? `Não achei o ${codigo}. É este?` : 'Qual deles?'), no('div', 'quais', ...r.map(([v]) => { const b = botao('', '', () => achar(v.numero)); b.append(no('b', '', v.numero), ` ${v.de.nome} → ${v.para.nome}, ${quando(v.partida, v.de)} ${as(horaLocal(v.partida, v.de))}`); return b; })));
};
busca.addEventListener('submit', (e) => { e.preventDefault(); achar(numero.value); });
setInterval(() => { if (naTela && !document.hidden && viagem.dela) {
    virouODia();
    titular();
    pintarAchado();
    oferecerAgenda();
} }, 15000);
const LINK = /^#(buscar-)?([A-Z0-9]{3,8})-(\d{4}-\d\d-\d\d)(?:-([A-Z]{3}))?(?:\+(\d{1,3}))?$/;
const COFRE = 'portao', semAtraso = (x) => (x ?? '').replace(/\+\d+$/, ''), guardado = () => { try {
    return JSON.parse(localStorage.getItem(COFRE));
}
catch {
    return null;
} }, guardar = (x) => { try {
    if (x)
        localStorage.setItem(COFRE, JSON.stringify(x));
    else
        localStorage.removeItem(COFRE);
    return true;
}
catch {
    return false;
} };
let salvo = false;
const chaveDe = (v) => { const iso = diaLocal(v.partida, v.de); return `${v.numero}-${iso}${V.buscar(v.numero, iso).length > 1 ? '-' + v.de.sigla : ''}`; }, chaveDoVoo = () => chaveDe(viagem.voo) + (viagem.atraso ? '+' + viagem.atraso : '');
const anotado = (v) => { const [portao = '', assento = '', atraso = 0] = guardado()?.notas?.[chaveDe(v)] ?? []; return { portao, assento, atraso }; };
const meuVoo = () => { const g = guardado(), [, , num, iso, de, atraso] = g?.link?.match(LINK) ?? []; if (!num)
    return null; const r = V.buscar(num, iso), v = r.find((x) => x.de.sigla === de) ?? r[0]; return v && v.chegada + +(atraso ?? 0) * MIN > agora() - 3 * HORA ? g : null; };
const usar = () => ({ digitado: viagem.dela && (viagem.digitado || !meuVoo()) });
let aGuardar;
const gravarAgora = () => { clearTimeout(aGuardar); const h = viagem.dela ? '#' + (viagem.recebido ? 'buscar-' : '') + chaveDoVoo() : ''; if (h && viagem.digitado) {
    const { portao, assento, atraso, buscar } = viagem, era = salvo, k = chaveDe(viagem.voo), notas = { ...guardado()?.notas };
    delete notas[k];
    if (portao || assento || atraso)
        notas[k] = [portao, assento, atraso];
    salvo = guardar({ link: '#' + chaveDoVoo(), buscar, notas: Object.fromEntries(Object.entries(notas).slice(-6)) });
    if (salvo !== era)
        pintarBilhete();
} if (h ? location.hash === h : !LINK.test(location.hash))
    return; try {
    history.replaceState(null, '', h || location.pathname + location.search);
}
catch { } };
ouvintes.push(() => { clearTimeout(aGuardar); aGuardar = setTimeout(gravarAgora, 500); });
document.addEventListener('visibilitychange', () => { if (document.hidden && viagem.dela)
    gravarAgora(); });
const mandar = async (b) => {
    const v = viagem.voo, data = (t, p) => `${diaDaSemana(local(t, p))}, ${local(t, p).getUTCDate()} ${mesCurto.format(local(t, p))}`, sai = data(saida(), v.de), chega = data(chegadaDita(), v.para), vira = sai !== chega, link = `${location.origin}/#buscar-${chaveDoVoo()}`;
    const texto = `${v.numero} · ${lugar(v.de)} → ${lugar(v.para)}\nSai ${as(horaLocal(saida(), v.de))}${vira ? ` de ${sai}` : ''} e pousa ${as(horaLocal(chegadaDita(), v.para))}${vira ? ` de ${chega}` : `, ${sai}`} ${viagem.atraso ? `(já com ${duracao(viagem.atraso)} de atraso)` : '(horário previsto)'}.\nVeja quanto falta: ${link}`, s = $('span', b), antes = b.dataset.diz ??= s.textContent;
    try {
        if (navigator.share) {
            await navigator.share({ text: texto });
            return depois(b, 'Mandado.');
        }
        await navigator.clipboard.writeText(texto);
        s.textContent = 'Copiado';
        depois(b, 'Copiado. É só colar na conversa.');
    }
    catch (e) {
        if (e.name === 'AbortError')
            return;
        s.textContent = 'Não deu';
    }
    setTimeout(() => { s.textContent = antes; }, 2600);
};
$$('.mandar').forEach((b) => b.addEventListener('click', () => mandar(b)));
const UA = navigator.userAgent, android = /Android/.test(UA), abreFolha = /iPhone|iPad/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1), embutido = /Instagram|FBA[NV]|FB_IAB|TikTok|musical_ly/.test(UA), FUSO = { '-180': 'America/Sao_Paulo', '-240': 'America/Manaus', '-300': 'America/Rio_Branco', '-120': 'America/Noronha' };
const esperando = () => viagem.buscar || saida() <= agora();
const avisos = () => (esperando() ? [[60, 'Falta 1 hora para pousar'], [15, 'Faltam 15 minutos para pousar']] : [[180, 'Faltam 3 horas para o voo'], [45, 'Faltam 45 minutos: confira o portão']]).filter(([m]) => (esperando() ? chegadaDita() : saida()) - m * MIN > agora());
const tocaAs = () => { const c = esperando(), fim = c ? chegadaDita() : saida(), p = c ? viagem.voo.para : viagem.voo.de; return avisos().map(([m]) => as(horaLocal(fim - m * MIN, p)) + (diaLocal(fim - m * MIN, p) === diaLocal(fim, p) ? '' : ' da véspera')); };
const porNaAgenda = ({ uid, t, fim, p, q = p, titulo, onde, notas, toques }) => {
    if (android) {
        const z = (x) => new Date(x + SALTO).toISOString().slice(0, 19).replace(/[-:]/g, '') + 'Z', u = new URL('https://calendar.google.com/calendar/render');
        for (const [k, x] of Object.entries({ action: 'TEMPLATE', text: titulo, dates: `${z(t)}/${z(fim)}`, location: onde ?? '', details: notas }))
            u.searchParams.set(k, x);
        window.open(u, '_blank', 'noopener');
        return;
    }
    const limpo = (x) => x.replace(/[\\,;]/g, '\\$&').replace(/\n/g, '\\n'), hora = (x, k) => `;TZID=${FUSO[k.fuso]}:${local(x, k).toISOString().slice(0, 19).replace(/[-:]/g, '')}`, desvio = (f) => `-0${-f / 60}00`;
    const linhas = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Orquestrator//Portao//PT-BR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', ...[...new Set([p.fuso, q.fuso])].flatMap((f) => ['BEGIN:VTIMEZONE', 'TZID:' + FUSO[f], 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:' + desvio(f), 'TZOFFSETTO:' + desvio(f), 'END:STANDARD', 'END:VTIMEZONE']),
        'BEGIN:VEVENT', `UID:${uid}@portao.orquestrator.ai`, `SEQUENCE:${Math.floor(Date.now() / 1000)}`, `DTSTAMP:${new Date().toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`, 'DTSTART' + hora(t, p), 'DTEND' + hora(fim, q), 'SUMMARY:' + limpo(titulo), ...(onde ? ['LOCATION:' + limpo(onde)] : []), 'DESCRIPTION:' + limpo(notas), ...toques.flatMap(([m, x]) => ['BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + limpo(x), `TRIGGER:-PT${m}M`, 'END:VALARM']), 'END:VEVENT', 'END:VCALENDAR'];
    const u = URL.createObjectURL(new Blob([linhas.map((l) => l.match(/.{1,60}/gu).join('\r\n ')).join('\r\n') + '\r\n'], { type: 'text/calendar;charset=utf-8' })), a = no('a');
    a.href = u;
    a.download = `${uid}.ics`;
    a.hidden = true;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 6e4);
};
const SALVOU = abreFolha || android ? 'Salvou na agenda?' : 'Abra o arquivo que baixou e salve na agenda.';
const agendar = (b) => {
    const v = viagem.voo, chega = esperando(), t = chega ? chegadaDita() : saida(), p = chega ? v.para : v.de, o = conferir(v, chega);
    porNaAgenda({ uid: chaveDe(v) + (chega ? '-pouso' : ''), t, fim: chega ? t + 30 * MIN : chegadaDita(), p, q: chega ? p : v.para, titulo: chega ? `${v.numero} pousa em ${v.para.nome}` : `${v.numero} · ${v.de.nome} → ${v.para.nome}`, onde: `${lugar(p)}, aeroporto ${p.sigla}`, toques: avisos(),
        notas: `${viagem.atraso ? `Já com ${duracao(viagem.atraso)} de atraso` : 'Hora marcada'}. Se mudar, a agenda não fica sabendo.\n${o ? `\n${o.portao && !chega ? 'Portão e atraso' : 'Atraso'}, no dia: ${o.url}\n${procure(v, o).trim()}` : ''}\nQuanto falta: ${location.origin}/#${chega ? 'buscar-' : ''}${chaveDoVoo()}` });
    depois(b, SALVOU, true);
};
$$('.agenda').forEach((b) => b.addEventListener('click', () => agendar(b)));
const oferecerAgenda = () => { const nao = embutido || (viagem.dela && !avisos().length); $$('.acoes .agenda').forEach((b) => { b.hidden = nao; }); };
ouvintes.push(oferecerAgenda);
const feito = no('div', 'feito');
feito.setAttribute('role', 'status');
let jaPediu = false;
const depois = (b, titulo, agenda) => {
    const certo = android ? ' Este voo fica guardado nesta página: é só abrir de novo.' : agenda ? `${abreFolha ? ` Toca ${tocaAs().join(' e ')}.` : ''} Se o voo atrasar, ela não fica sabendo: ${conferir(viagem.voo, esperando()) ? 'o link para conferir vai junto.' : 'só a companhia sabe.'}` : '', doApp = viagem.buscar ? 'No app, o voo fica num bilhete: quanto falta para pousar, até sem internet, e a esteira que você anotar.' : 'No app, a viagem cabe num bilhete: quanto falta, o portão e o assento que você anotou, até no modo avião. Voou? Confirme, e ela entra no seu Passaporte.', pedir = $('.decolagem .pedir').cloneNode(true);
    pedir.hidden = false;
    pedir.classList.add('preto-cheio');
    (b.closest('.acoes') ?? $('#o-bilhete > .miudo')).after(feito);
    feito.replaceChildren(no('p', '', no('b', '', titulo), certo), ...(android || jaPediu ? [] : [no('p', '', doApp), pedir, no('small', '', $('main').dataset.depois)]));
    jaPediu = true;
    mudar(usar());
    setTimeout(() => feito.scrollIntoView({ block: 'nearest', behavior: suave }), 350);
};
const caminhos = (a) => {
    const dia = maisDias(hoje(), 30), quandoLembra = new Date(dia + 'T12:00:00Z'), zap = no('a', 'botao', no('span', '', 'No WhatsApp', no('small', '', 'a Orquestrator, que faz o app, te chama'))), c = no('div', 'caminhos');
    zap.href = a.href;
    zap.rel = 'noopener';
    const lembrete = botao('botao vazado', '', () => { const t = Date.parse(dia + 'T13:00:00Z'); porNaAgenda({ uid: 'lembrete-do-app', t, fim: t + 15 * MIN, p: brasilia, titulo: 'O app Portão já saiu?', notas: `Você pediu este lembrete na página do Portão.\nVeja em ${location.origin}`, toques: [[0, 'O app Portão já saiu?']] }); c.replaceChildren(no('p', '', no('b', '', SALVOU), ` No dia ${quandoLembra.getUTCDate()} de ${formato({ month: 'long' }).format(quandoLembra)}, ela pergunta se o app já saiu.`)); });
    lembrete.append(no('span', '', 'Na minha agenda', no('small', '', 'lembrete em um mês, sem passar contato')));
    c.setAttribute('role', 'group');
    c.setAttribute('aria-label', 'Como você quer saber?');
    c.append(no('p', '', no('b', '', 'Como você quer saber?')), zap, lembrete);
    return c;
};
document.addEventListener('click', (e) => { const a = e.target.closest?.('a.pedir'); if (!a || android || embutido || $('main').dataset.direto || a.closest('.perguntas') || e.metaKey || e.ctrlKey)
    return; e.preventDefault(); const c = caminhos(a); a.hidden = true; if (a.nextElementSibling?.matches('small,.miudo'))
    a.nextElementSibling.hidden = true; a.after(c); $('a', c).focus({ preventScroll: true }); setTimeout(() => c.scrollIntoView({ block: 'nearest', behavior: suave }), 60); });
const lerLink = (h = location.hash) => {
    const [, mandado, num, iso, de, atraso] = h.replace(/%2B/i, '+').match(LINK) ?? [];
    if (!num)
        return false;
    const r = V.buscar(num, iso), v = r.find((x) => x.de.sigla === de) ?? r[0];
    numero.value = num;
    if (!v) {
        limpar();
        numero.value = num;
        responder(frase(`O ${num} de ${iso.slice(8)}/${iso.slice(5, 7)} não aparece na programação. `, botao('elo', 'Ver os próximos dias', () => achar(num)), '.'));
        return true;
    }
    if (v.chegada + (atraso ?? 0) * MIN <= agora() - 3 * HORA) {
        responder(frase(`Pelo horário previsto, o ${v.numero} de ${local(v.partida, v.de).getUTCDate()} ${mesCurto.format(local(v.partida, v.de))} já pousou.`));
        return true;
    }
    responder(frase(mandado ? 'Alguém mandou este voo para você.' : 'Achei.'));
    escolher(v, r);
    if (mandado)
        porBuscar(true);
    const g = guardado(), meu = !mandado && semAtraso(g?.link) === semAtraso(h);
    mudar({ recebido: !!mandado, digitado: !mandado, ...(mandado || atraso ? { atraso: Math.min(180, +(atraso ?? 0)) } : {}) });
    if (!mandado)
        porBuscar(!!(meu && g.buscar));
    return true;
};
const reabrir = () => { const g = meuVoo(); if (g && lerLink(g.link) && viagem.dela)
    responder(frase('O seu voo ficou guardado neste aparelho.')); };
addEventListener('hashchange', () => { const mesmo = viagem.dela && !viagem.recebido && semAtraso(location.hash) === '#' + chaveDe(viagem.voo); if (mesmo || lerLink())
    setTimeout(mostrarAchado, 300); });
const bil = $('.bilhete'), B = (n) => $(`[data-b=${n}]`, bil), arco = $('.b-arco', bil);
const porArco = (f) => { const x = 8 + 104 * f, y = 44 - 60 * f * (1 - f), a = Math.atan2(60 * (2 * f - 1), 104) * 57.3; $('.f', arco).setAttribute('d', f > 0 ? `M8 44Q${8 + 52 * f} ${44 - 30 * f} ${x} ${y}` : 'M8 44'); $('.v', arco).setAttribute('transform', `translate(${x} ${y}) rotate(${a}) scale(.23)`); };
const pintarBilhete = () => {
    const { voo: v, atraso, buscar, dela } = viagem;
    if (!v)
        return;
    const p = v.partida + atraso * MIN, c = v.chegada + atraso * MIN, t = agora();
    B('num').textContent = v.numero;
    bil.setAttribute('aria-label', `Bilhete do voo ${v.numero}, de ${v.de.nome} para ${v.para.nome}`);
    B('icone').setAttribute('href', buscar ? '#i-pessoa' : '#i-aviao');
    B('data').textContent = diaBilhete(v.partida, v.de);
    for (const [k, porto, x, plan] of [['de', v.de, p, v.partida], ['para', v.para, c, v.chegada]]) {
        B(k).textContent = porto.sigla;
        B(k + '-cidade').textContent = porto.cidade;
        B(k + '-hora').textContent = horaLocal(x, porto);
        const s = B(k + '-plano');
        s.hidden = !atraso;
        s.textContent = horaLocal(plan, porto);
        const d = B(k + '-dia'), outro = diaLocal(x, porto) !== diaLocal(v.partida, v.de);
        d.hidden = !outro;
        if (outro) {
            const j = local(x, porto);
            d.textContent = `${doisD(j.getUTCDate())} ${mesCurto.format(j)}`;
        }
    }
    B('esteira').textContent = dela ? (buscar ? 'aparece no telão' : 'no telão') : '4';
    B('esteira-diz').textContent = buscar ? 'Esteira, onde a mala sai' : 'Esteira';
    B('esteira').classList.toggle('la', dela);
    B('nota').hidden = !atraso;
    B('nota-texto').textContent = `+${atraso} min · Atraso informado`;
    porArco(Math.min(1, Math.max(0, (t - p) / (c - p))));
    for (const k of ['portao', 'assento']) {
        const e = B(k);
        e.closest('div').hidden = buscar;
        if (document.activeElement !== e)
            e.value = viagem[k];
    }
    B('portao-diz').textContent = viagem.portao ? 'Portão anotado' : 'Portão';
    B('pe').textContent = buscar ? 'Buscar alguém · horários locais' : dela && !viagem.portao ? 'O portão sai no dia, no telão. Anote aqui.' : 'Horários locais · estimativa pela programação';
    $('#bilhete-diz').textContent = dela ? `${!salvo || !viagem.digitado ? '' : abreFolha && p - t > 6 * DIA ? 'Guardado neste aparelho. O iPhone pode apagar se você ficar uma semana sem abrir: ponha também na agenda. ' : 'Guardado só neste aparelho. '}${buscar ? 'Não vale como cartão de embarque.' : 'Não é o cartão de embarque: esse você pega no site ou no app da companhia.'}` : buscar ? 'Esteira é onde a mala sai. O número aparece no telão; o 4 é de exemplo.' : 'Portão é a porta do avião; esteira, onde a mala sai. O 12, o 8A e o 4 são de exemplo.';
    $('#primeira-vez').hidden = dela;
    const diaDoPouso = diaLocal(c, v.para) === diaLocal(t, v.para) ? '' : `${semPonto(quando(c, v.para))}, `;
    $('#chave-diz').textContent = c <= t ? '' : buscar ? `Pousa ${diaDoPouso}${as(horaLocal(c, v.para))}. ${falta(c - t)} para pousar.` : p <= t ? `Pousa ${diaDoPouso}${as(horaLocal(c, v.para))}. ${falta(c - t)} para pousar.` : `Sai ${diaLocal(p, v.de) === diaLocal(t, v.de) ? '' : `${semPonto(quando(p, v.de))}, `}${as(horaLocal(p, v.de))}. ${p - 45 * MIN > t ? `${falta(p - t)}.` : 'O embarque pode fechar até 40 minutos antes.'}`;
    pintarCanhoto();
    pintarKit();
    contar();
};
const kit = $('#kit'), itens = $('#kit-itens');
const linhaDoKit = (figura, titulo, texto, faz) => { const dentro = [icone(figura), no('b', '', titulo), no('span', '', texto)]; if (typeof faz === 'string') {
    const a = no('a', 'k', ...dentro, icone('fora'));
    a.href = faz;
    a.target = '_blank';
    a.rel = 'noopener';
    return no('li', '', a);
} return no('li', '', no('div', 'k', ...dentro)); };
const seuCanhoto = $('#canhoto-seu'), pintarCanhoto = () => {
    const { dela } = viagem, foi = dela && chegadaDita() <= agora(), av = dela ? avisos().map(([m]) => m) : [], agenda = !foi && av.length && !embutido, faz = foi ? 'outro' : agenda ? 'agenda' : 'mandar';
    $('.canhoto.pedir').hidden = dela || !!$('.sai > .caminhos');
    for (const c of $$('.sai > .caminhos'))
        c.hidden = dela;
    seuCanhoto.hidden = !dela;
    seuCanhoto.dataset.faz = faz;
    $('span', seuCanhoto).textContent = { outro: 'Procurar outro voo', agenda: 'Pôr na agenda', mandar: 'Mandar este voo' }[faz];
    $('small', seuCanhoto).textContent = faz === 'outro' ? '' : faz === 'mandar' ? 'Quem espera vê quanto falta.' : android ? 'Abre a Google Agenda com o voo preenchido. O aviso é o que você usa nela.' : !abreFolha ? 'Baixa o voo para a sua agenda. Ao salvar, confira a hora do aviso.' : esperando() ? (av.length > 1 ? 'Toca 1 hora antes de pousar e de novo faltando 15 minutos.' : 'Toca faltando 15 minutos para pousar.') : av.length > 1 ? `Toca ${tocaAs()[0]}, para você sair, e ${tocaAs()[1]}, para olhar o portão.` : 'Toca faltando 45 minutos, para você olhar o portão.';
};
seuCanhoto.addEventListener('click', () => ({ agenda: agendar, mandar, outro: () => { scrollTo({ top: 0, behavior: suave }); $('#ceu-todo').click(); } })[seuCanhoto.dataset.faz](seuCanhoto));
const pintarKit = () => {
    const { voo: v, dela } = viagem, t = agora();
    kit.hidden = !dela || chegadaDita() + (viagem.buscar ? 3 * HORA : 0) <= t;
    if (kit.hidden)
        return;
    const chega = esperando(), o = conferir(v, chega), d = noDia(), ate = v.partida - 120 * MIN, h = horaLocal(ate, v.de), dia = diaLocal(ate, v.de) === diaLocal(v.partida, v.de) ? '' : diaLocal(ate, v.de) === diaLocal(t, v.de) ? ' de\u00a0hoje' : ` de\u00a0${diaDaSemana(local(ate, v.de))}`;
    const nome = viagem.buscar ? 'Enquanto espera' : chega ? 'Antes de pousar' : saida() - t < 45 * MIN ? 'Agora, no aeroporto' : 'Antes de sair de casa', onde = o && (d ? `Veja ${o.em} ${o.nome}.${chega || o.portao ? '' : ' O portão sai no telão.'}${procure(v, o)}` : `Só dá para saber no dia. Volte aqui, e isto abre ${artigo(o)} ${o.nome}.`), chave = [v.numero, v.partida, nome, onde, ate < t, saida() - t < 45 * MIN, viagem.atraso].join('|');
    if (itens.dataset.chave === chave)
        return;
    itens.dataset.chave = chave;
    $('#kit-nome').textContent = nome;
    const glossario = no('details', 'k'), termo = (t, x) => [no('b', '', t), x];
    glossario.append(no('summary', '', icone('duvida'), no('b', '', 'Primeira vez voando?'), no('span', '', 'Cartão de embarque, portão, esteira, conexão e modo avião.')), no('p', '', ...termo('Cartão de embarque', ' é o que deixa você entrar: pegue no site ou no app da companhia, com o código da reserva que está no e-mail. '), ...termo('Portão', ' é a porta do seu avião. '), ...termo('Esteira', ' é onde a mala sai. '), ...termo('Conexão', ' é trocar de avião no caminho. '), ...termo('Modo avião', ' é o botão do celular que corta o sinal: pedem para ligar no voo.')));
    itens.replaceChildren(...(chega ? [] : [linhaDoKit('relogio', saida() - t < 45 * MIN ? 'Hora de estar no portão' : ate < t ? 'Já é hora de ir' : `Chegue até ${h < '02' ? 'a' : 'as'} ${h}${dia}`, saida() - t < 45 * MIN ? 'Dependendo da companhia, o embarque fecha até 40 minutos antes do voo.' : ate < t ? `O recomendado era chegar até ${h < '02' ? 'a' : 'as'} ${h}, 2 horas antes.` : '2 horas antes, como recomenda o Ministério do Turismo. Confirme com a companhia.')]), ...(o ? [linhaDoKit(chega ? 'relogio' : 'aviao', !chega && o.portao ? 'Portão e atraso' : d ? 'Atrasou ou foi cancelado?' : 'E se atrasar?', onde, d && o.url)] : []), chega ? linhaDoKit('mala', 'Esteira', 'É onde a mala sai. O número aparece no telão quando o avião pousa.') : no('li', '', glossario));
};
const passo = () => { const { voo: v, atraso } = viagem, p = v.partida + atraso * MIN, c = v.chegada + atraso * MIN, t = agora(); return t >= c ? ['Horário previsto encerrado', ''] : viagem.buscar ? ['Falta para pousar', emPalavras(c - t), t < p ? `Para sair, falta ${emPalavras(p - t)}` : ''] : t >= p ? ['Chegada em', contagem(c - t)] : ['Partida em', contagem(p - t)]; };
const contar = () => { if (!viagem.voo)
    return; const [a, b, antes] = passo(), e = B('conta-antes'); B('conta-diz').textContent = a; B('conta').textContent = b; e.hidden = !antes; if (antes)
    e.textContent = antes; };
for (const k of ['portao', 'assento']) {
    B(k).addEventListener('input', (e) => { const x = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4); e.target.value = x; mudar({ [k]: x, ...usar() }); });
    B(k).addEventListener('focus', (e) => e.target.select());
    B(k).addEventListener('keydown', (e) => { if (e.key === 'Enter')
        e.target.blur(); });
}
setInterval(() => { if (bilheteNaTela && !document.hidden)
    pintarBilhete(); }, 30000);
ouvintes.push(pintarBilhete);
let bilheteNaTela = false;
visivel(bil, (v) => { bilheteNaTela = v; if (v)
    pintarBilhete(); });
setInterval(() => { if (bilheteNaTela && !document.hidden)
    contar(); }, 1000);
let vigia;
const imprimir = () => { vigia?.disconnect(); oBilhete.classList.add('imprimindo'); };
function armar() { vigia?.disconnect(); if (calmo)
    return; oBilhete.classList.remove('imprimindo'); vigia = new IntersectionObserver((v) => { if (v.some((x) => x.isIntersecting))
    imprimir(); }, { threshold: 0.35 }); vigia.observe(oBilhete); }
const verBilhete = () => { bil.focus({ preventScroll: true }); requestAnimationFrame(() => { const q = oBilhete.getBoundingClientRect(), sobra = innerHeight - 56 - $('.sai').getBoundingClientRect().height; scrollTo({ top: q.top + scrollY - 56 - (largo.matches ? Math.max(14, sobra / 2) : 14), behavior: suave }); }); };
armar();
bil.tabIndex = -1;
$('#achado .botao').addEventListener('click', (e) => { e.preventDefault(); verBilhete(); });
const radio = (botoes, faz) => { const ligar = (b, foco) => { botoes.forEach((x) => { const sim = x === b; x.setAttribute('aria-checked', String(sim)); x.tabIndex = sim ? 0 : -1; }); if (foco)
    b.focus(); }; botoes.forEach((b, i) => { b.tabIndex = b.getAttribute('aria-checked') === 'true' ? 0 : -1; b.addEventListener('click', () => { ligar(b); faz(b); }); b.addEventListener('keydown', (e) => { const p = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (p) {
    e.preventDefault();
    const x = botoes[(i + p + botoes.length) % botoes.length];
    ligar(x, true);
    faz(x);
} }); }); return ligar; };
const chaveBuscar = $$('#bilhete [data-buscar]'), ligarBuscar = radio(chaveBuscar, (b) => mudar({ buscar: b.dataset.buscar === '1' })), porBuscar = (sim) => { ligarBuscar(chaveBuscar[sim ? 1 : 0]); mudar({ buscar: sim }); };
$('#vou-buscar').addEventListener('click', () => { porBuscar(true); verBilhete(); });
const linhas = $('#linhas'), LETRAS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789', quadro = { sigla: 'GRU', chega: false, cidade: '', pagina: 0, voos: [], visto: false }, qualPorto = $('#qual-porto'), deOnde = $('#de-onde'), CURTOS = { FLN: 'Floripa', SDU: 'S. Dumont', IGU: 'Foz', RAO: 'Ribeirão', SJK: 'S. J. Campos', PPB: 'Prudente', JDO: 'Juazeiro N.', VDC: 'V. Conquista', JJD: 'Jeri' };
for (const [k, x] of Object.entries(CURTOS))
    if (V.porSigla[k])
        V.porSigla[k].curto = x;
const letras = (n, classe) => no('span', 'letras ' + classe, ...Array.from({ length: n }, () => no('i', '', no('b'))));
const bater = (caixa, texto, atraso) => { [...caixa.children].forEach((p, i) => { const e = p.firstChild, fim = texto[i] ?? ''; clearTimeout(e.vez); if (e.textContent === fim)
    return; if (calmo || !quadro.visto) {
    e.textContent = fim;
    return;
} let k = 2 + ((i * 7 + atraso) % 4); const bate = () => { p.classList.remove('bate'); void p.offsetWidth; p.classList.add('bate'); e.vez = setTimeout(() => { e.textContent = k-- ? LETRAS[Math.floor(Math.random() * 36)] : fim; if (k >= 0)
    bate(); }, 65); }; e.vez = setTimeout(bate, atraso * 55 + i * 16); }); };
const pintarQuadro = () => {
    const grande = largo.matches, quantas = grande ? 7 : 5, util = linhas.clientWidth - 12, cabe = (c) => c * 0.83 + 1.5, cel = grande ? 40 : Math.min(30, (util - 22.6) / 14.61), cidade = !grande && cel < 30 ? 12 : Math.floor((util - cel * (grande ? 1 : 0.5) - (grande ? 11 : 5) * cabe(cel)) / cabe(cel)), t = agora(), porto = V.porSigla[quadro.sigla], chaveQ = `${quantas}|${cidade}`;
    if (linhas.dataset.c !== chaveQ) {
        linhas.dataset.c = chaveQ;
        $('#quadro').style.setProperty('--cel', cel.toFixed(2) + 'px');
        linhas.replaceChildren(...Array.from({ length: quantas }, (_, i) => no('li', '', (() => { const b = botao('', '', () => { const v = quadro.voos[i], chega = quadro.chega; if (!v)
            return; ligarBuscar(chaveBuscar[chega ? 1 : 0]); viagem.buscar = chega; escolher(v); numero.value = v.numero; responder(ajuda); verBilhete(); }); b.append(letras(5, 'h'), letras(cidade, 'c'), letras(6, 'v')); return b; })())));
    }
    const todos = V.painel(quadro.sigla, quadro.chega, t, 24).filter((v) => comercial(v) && (!quadro.cidade || (quadro.chega ? v.de : v.para).sigla === quadro.cidade));
    const meu = (v) => viagem.dela && v.numero === viagem.voo.numero && v.partida === viagem.voo.partida;
    if (quadro.achar) {
        quadro.achar = false;
        quadro.pagina = Math.max(0, Math.floor(todos.findIndex(meu) / quantas));
    }
    if (quadro.pagina * quantas >= todos.length)
        quadro.pagina = 0;
    const ini = quadro.pagina * quantas;
    quadro.voos = todos.slice(ini, ini + quantas);
    $('#quadro-nome').textContent = porto.nome;
    $('#quadro-modo').textContent = quadro.chega ? 'Chegadas' : 'Partidas';
    $('#quadro-hora').textContent = horaLocal(t, porto);
    $('#quadro-lugar').textContent = quadro.chega ? 'Origem' : 'Destino';
    $('#mais-cedo').hidden = !quadro.pagina;
    $('#mais-tarde').hidden = ini + quantas >= todos.length;
    const vazio = $('#quadro-vazio');
    vazio.hidden = todos.length > 0;
    vazio.textContent = `Nenhum voo ${quadro.chega ? 'chegando' : 'saindo'} aqui nas próximas 24 horas.`;
    [...linhas.children].forEach((li, i) => { const v = quadro.voos[i], b = li.firstChild; li.hidden = !v; li.classList.toggle('seu', !!v && meu(v)); delete li.dataset.dia; if (!v)
        return; const outroDia = (x) => (quadro.chega ? diaLocal(x.chegada, x.para) : diaLocal(x.partida, x.de)) !== diaLocal(t, porto); if (outroDia(v) && (!i || !outroDia(quadro.voos[i - 1])))
        li.dataset.dia = 'Amanhã'; const o = quadro.chega ? v.de : v.para, h = quadro.chega ? horaLocal(v.chegada, v.para) : horaLocal(v.partida, v.de); b.setAttribute('aria-label', `${outroDia(v) ? 'amanhã, ' : ''}${h}, ${quadro.chega ? 'de' : 'para'} ${o.nome}, voo ${v.numero}. Pôr no bilhete`); [h, cidade > 17 ? (o.nome.length > cidade - 5 ? CURTOS[o.sigla] ?? o.nome : o.nome).toUpperCase().slice(0, cidade - 5).padEnd(cidade - 3) + o.sigla : (o.nome.length > cidade ? CURTOS[o.sigla] ?? o.nome : o.nome).toUpperCase().slice(0, cidade), v.numero].forEach((x, k) => bater(b.children[k], x, i)); });
};
const cidades = () => { const v = new Map(); for (const x of V.painel(quadro.sigla, quadro.chega, agora(), 24))
    if (comercial(x)) {
        const o = quadro.chega ? x.de : x.para;
        v.set(o.sigla, o);
    } if (!v.has(quadro.cidade))
    quadro.cidade = ''; quadro.pagina = 0; $('#de-onde-diz').textContent = quadro.chega ? 'Vindo de onde?' : 'Para onde?'; deOnde.replaceChildren(new Option('Tanto faz', ''), ...[...v.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map((o) => new Option(o.nome, o.sigla))); deOnde.value = quadro.cidade; };
let ligarChega;
const chaveChega = $$('#painel [data-chega]'), abrirPainel = (sigla, cidade) => { quadro.sigla = sigla; qualPorto.value = sigla; if (cidade) {
    quadro.cidade = cidade;
    if (quadro.chega) {
        quadro.chega = false;
        ligarChega(chaveChega[0]);
    }
} cidades(); pintarQuadro(); };
{
    const rotulo = (p) => (p.nome === p.cidade ? p.nome : `${p.nome} (${p.cidade})`), grupo = (nome, v) => { const g = no('optgroup'); g.label = nome; g.append(...v.map((p) => new Option(rotulo(p), p.sigla))); return g; };
    qualPorto.append(grupo('Mais movimentados', V.portos.slice(0, 14)), grupo('Todos', V.portos.slice(14).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))));
    qualPorto.value = quadro.sigla;
    qualPorto.addEventListener('change', () => abrirPainel(qualPorto.value));
    deOnde.addEventListener('change', () => { quadro.cidade = deOnde.value; quadro.pagina = 0; pintarQuadro(); });
    ligarChega = radio(chaveChega, (b) => { quadro.chega = b.dataset.chega === '1'; cidades(); pintarQuadro(); });
    $('#mais-tarde').addEventListener('click', () => { quadro.pagina++; pintarQuadro(); });
    $('#mais-cedo').addEventListener('click', () => { quadro.pagina--; pintarQuadro(); if (!quadro.pagina)
        $('#mais-tarde').focus({ preventScroll: true }); });
    cidades();
    pintarQuadro();
    aoVer($('#quadro'), () => { quadro.visto = true; $$('.letras b', linhas).forEach((e) => { e.textContent = ''; }); pintarQuadro(); }, 0.45);
    let larg = innerWidth;
    addEventListener('resize', () => { if (innerWidth !== larg) {
        larg = innerWidth;
        pintarQuadro();
    } });
    let seguido = '';
    ouvintes.push(() => { if (!viagem.dela)
        return; const v = viagem.voo, chega = viagem.buscar, k = `${v.numero}|${v.partida}|${chega}`, porto = (chega ? v.para : v.de).sigla; if (k === seguido)
        return; seguido = k; quadro.achar = true; if (quadro.sigla === porto && quadro.chega === chega)
        return pintarQuadro(); quadro.chega = chega; quadro.cidade = ''; ligarChega(chaveChega[chega ? 1 : 0]); abrirPainel(porto); });
    let quadroNaTela = false;
    visivel($('#quadro'), (v) => { quadroNaTela = v; if (v && quadro.visto)
        pintarQuadro(); });
    setInterval(() => { if (quadroNaTela && !document.hidden)
        pintarQuadro(); }, 20000);
}
{
    const placa = $('#placa'), campo = $('#qual-portao'), num = $('#placa-numero'), pe = $('#placa-pe'), ouvir = $('#ouvir'), fala = window.speechSynthesis;
    let tocou = false, naPlaca = '12';
    const balancar = () => calmo || placa.animate([{ transform: 'none' }, { transform: 'rotate(-1.6deg)' }, { transform: 'rotate(1.1deg)' }, { transform: 'rotate(-.5deg)' }, { transform: 'none' }], { duration: 900, easing: 'ease-out' });
    const pintar = (x, ms = 150) => { naPlaca = x; marcar(num, x || '?', ms); num.dataset.n = String(x.length || 1); };
    let demo = ['12', 'É por ali.', false];
    const titulo = $('#t-portao'), frases = [titulo.innerHTML, 'E se o portão mudar?'];
    pintar('12', 0);
    ouvintes.push(() => { const d = viagem.dela, [n, diz, mudou] = d ? [viagem.portao, viagem.portao ? 'Anotado. Ele não esquece.' : 'Saiu no telão? Anote.', false] : demo, c0 = d && conferir(viagem.voo, false), o = c0?.portao ? c0 : null, hojeMesmo = d && noDia(); $('#placa-exemplo').hidden = d; titulo.innerHTML = frases[d ? 1 : 0]; trocarSe($('#placa-onde'), o ? o.url + hojeMesmo : '', ...(o ? (hojeMesmo ? [` Está ${o.em} `, eloDe(o), '.' + procure(viagem.voo, o)] : [` No dia, o link d${artigo(o)} ${o.nome} aparece aqui.`]) : [])); if (naPlaca !== n)
        pintar(n); pe.textContent = diz; placa.classList.toggle('mudou', mudou); placa.setAttribute('aria-label', d ? `Placa de aeroporto: portão ${n || 'ainda sem número'}.` : 'Placa de aeroporto, de exemplo: o portão muda de 12 para 47 enquanto você lê.'); if (document.activeElement !== campo)
        campo.value = d ? viagem.portao : ''; });
    ouvintes.push(() => { const v = viagem.voo; if (!v)
        return; escrever('aviso-ida', `${v.numero} · ${v.de.sigla} → ${v.para.sigla}`); escrever('ida-hora', horaLocal(v.partida + (viagem.atraso - 45) * MIN, v.de)); });
    campo.addEventListener('focus', () => { tocou = true; campo.select(); });
    campo.addEventListener('input', () => { tocou = true; const x = campo.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4); campo.value = x; demo = [x || '12', x ? 'Anotado. Ele não esquece.' : 'É por ali.', false]; balancar(); mudar({ portao: x || (viagem.dela ? '' : '12'), ...usar() }); });
    campo.addEventListener('keydown', (e) => { if (e.key === 'Enter')
        campo.blur(); });
    aoVer(placa, async () => { await espera(calmo ? 0 : 1900); if (tocou || viagem.dela)
        return; for (const x of calmo ? ['47'] : ['31', '08', '47']) {
        pintar(x);
        if (!calmo)
            await espera(330);
        if (tocou || viagem.dela)
            return;
    } demo = ['47', 'Agora é por aqui.', true]; EXEMPLO.portao = '47'; balancar(); mudar({ portao: '47' }); }, 0.6);
    if (!fala)
        ouvir.hidden = true;
    else
        ouvir.addEventListener('click', () => { fala.cancel(); const f = new SpeechSynthesisUtterance(naPlaca ? `Segundo sua anotação. Portão de embarque ${naPlaca}. Confirme no aeroporto.` : 'Escreva o número do portão.'); f.lang = 'pt-BR'; const voz = fala.getVoices().find((x) => x.lang.replace('_', '-') === 'pt-BR'); if (voz)
            f.voice = voz; f.onstart = () => ouvir.classList.add('falando'); f.onend = f.onerror = () => ouvir.classList.remove('falando'); fala.speak(f); });
}
{
    const min = $('#minutos'), saida = $('#quanto-diz'), mais = $('#mais'), lista = $('#ajustes'), roda = $('#roda');
    let tocou = false, dela = false;
    const linha = (nomeIcone, texto, velho, novo, aperto) => no('li', aperto ? 'aperto' : '', icone(nomeIcone), no('span', '', texto), no('span', '', ...(velho === novo ? [] : [no('s', '', velho)]), no('strong', '', novo)));
    const pintar = () => {
        const a = +min.value, v = viagem.voo, b = viagem.buscar;
        if (!v)
            return;
        $('#atraso').style.setProperty('--a', a);
        const pergunta = viagem.dela && !a;
        saida.textContent = a ? duracao(a) : pergunta ? 'Arraste' : '0\u00a0min';
        mais.textContent = a ? '+' + a : pergunta ? '?' : '0';
        $('#mais-diz').textContent = pergunta ? 'quanto' : 'min';
        min.setAttribute('aria-valuetext', a ? duracao(a) : 'nenhum atraso informado');
        const seg = viagem.dela ? null : V.painel(v.para.sigla, false, v.chegada + 85 * MIN, 5).filter(comercial).find((x) => x.para !== v.de), folga = seg && Math.round((seg.partida - v.chegada) / MIN), nova = seg && folga - a, avisa = b ? [v.chegada - 15 * MIN, v.para] : [v.partida - 45 * MIN, v.de];
        lista.replaceChildren(...(avisa[0] + a * MIN > agora() ? [linha('sino', a ? 'O aviso muda junto' : 'O aviso toca', horaLocal(...avisa), horaLocal(avisa[0] + a * MIN, avisa[1]))] : []), linha('aviao', b ? `Pousa em ${v.para.nome}` : `Você chega em ${v.para.nome}`, horaLocal(v.chegada, v.para), horaLocal(v.chegada + a * MIN, v.para)), ...(seg ? [linha('relogio', nova < 0 ? `Conexão para ${seg.para.nome}. Fale já com a companhia` : nova < 60 ? `Conexão para ${seg.para.nome}. Vai ser corrido` : `Conexão para ${seg.para.nome}`, duracao(folga), nova < 0 ? `−${duracao(-nova)}` : duracao(nova), nova < 60)] : []));
    };
    min.addEventListener('input', () => { tocou = true; feito.remove(); mudar({ atraso: +min.value }); voltear(); });
    ouvintes.push(() => { const o = viagem.dela && conferir(viagem.voo, esperando()); trocarSe($('#quem-atrasou'), o ? o.url : '', ...(o ? [`quem avisa é ${artigo(o)} `, eloDe(o)] : ['quem avisa é a companhia'])); if (viagem.dela !== dela) {
        dela = viagem.dela;
        min.value = String(dela ? viagem.atraso : 0);
        if (!dela)
            tocou = true;
    } if (viagem.voo) {
        min.value = String(viagem.dela ? viagem.atraso : min.value);
        pintar();
    } });
    let ate;
    const voltear = () => { if (calmo)
        return; roda.unpauseAnimations(); clearTimeout(ate); ate = setTimeout(() => roda.pauseAnimations(), 18000); };
    visivel($('.volta-no-ar'), (v) => { if (v)
        voltear();
    else {
        clearTimeout(ate);
        roda.pauseAnimations();
    } });
    roda.pauseAnimations();
    if (calmo)
        roda.setCurrentTime(1.2);
    if (!calmo)
        aoVer($('.espera-cena'), async () => { for (let a = 0; a <= 40 && !tocou && !viagem.dela; a += 5) {
            min.value = String(a);
            pintar();
            await espera(75);
        } }, 0.35);
    else
        min.value = '40';
}
{
    const tela = $('#ceu-noite'), noite = criarCeu(tela, V, mapa, NOITE, (w, h) => (innerWidth < 980 ? [Math.max(h * 0.55, $('.conversa').offsetTop + $('.conversa').offsetHeight - 14), 26, 22, 26] : [h * 0.44, w * 0.16, h * 0.07, 60])), pousa = $('#pousa'), conta = $('#falta');
    let v = null, vista = false;
    const chegada = () => v.chegada + (v === viagem.voo ? viagem.atraso : 0) * MIN;
    const qual = () => { const t = agora(), d = viagem.dela ? viagem.voo : null; if (d)
        return d; return ['BSB', 'GYN', 'CNF', 'REC', 'GRU'].map((s) => sorteio(s, true, t + 34 * MIN, 1, ['GRU', 'REC', 'SSA', 'POA', 'FOR', 'CGH'])).find((x) => x && x.partida < t) ?? sorteio('GRU', true, t + 34 * MIN, 4, ['REC']); };
    const contarNoite = () => { if (!v)
        return; const c = chegada(), r = c - agora(), foi = r <= 0; if (foi && v !== viagem.voo) {
        v = null;
        return pintar();
    } const s = Math.ceil(r / 1000); const h = horaLocal(c, v.para); pousa.textContent = h; conta.textContent = foi ? 'Já devia ter pousado' : `${r < HORA ? `Faltam ${Math.floor(s / 60)} min ${doisD(s % 60)} s` : falta(r)} para pousar`; $('#resposta').textContent = foi ? 'Já devia ter pousado' : falta(r).replace(/^Faltam? /, 'Pousa em '); $('#falta-diz').textContent = `${v.para.nome}, ${semPonto(quando(c, v.para))}. Pousa ${crase(h)}`; $('#falta-base').textContent = v === viagem.voo && viagem.atraso ? `Já com ${duracao(viagem.atraso)} de atraso.` : 'Horário previsto.'; escrever('aviso-hora', horaLocal(c - 15 * MIN, v.para)); };
    const pintar = () => { const n = qual(); if (!n)
        return; if (n !== v) {
        v = n;
        escrever('aviso-titulo', `${v.numero} · ${v.de.sigla} → ${v.para.sigla}`);
        noite.ir(agora());
        noite.focar(v, calmo || !vista ? 0 : 1000);
    } contarNoite(); };
    ouvintes.push(pintar);
    visivel($('#buscar'), (x) => { vista = x; if (x)
        pintar(); });
    let vez = 0;
    setInterval(() => { if (vista && !document.hidden) {
        contarNoite();
        if (++vez % 8 === 0)
            noite.ir(agora());
    } }, 1000);
    aoVer($('.conversa'), async () => { for (const p of $$('.conversa p')) {
        p.classList.add('chegou');
        if (!calmo)
            await espera(850);
    } }, 0.5);
    aoVer($('.casa'), () => $('#em-casa').classList.add('chegou-em-casa'), 0.55);
}
{
    const chave = $('#interruptor');
    for (const [ev, sim] of [['offline', 'true'], ['online', 'false']])
        addEventListener(ev, () => { if (chave.getAttribute('aria-checked') !== sim)
            chave.click(); });
    chave.addEventListener('click', (e) => { const b = e.currentTarget, sim = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', String(sim)); $('#sem-sinal').dataset.ligado = sim ? '1' : '0'; const [a, d] = $$('#t-sinal span'); for (const [x, some] of [[a, sim], [d, !sim]])
        if (some)
            x.setAttribute('aria-hidden', 'true');
        else
            x.removeAttribute('aria-hidden'); });
    const provar = () => { const v = viagem.voo; if (!v)
        return; escrever('linha-voo', `${v.numero} · ${v.de.sigla} → ${v.para.sigla}`); escrever('linha-conta', passo().slice(0, 2).join(' ').trim() + (viagem.atraso ? ` · já com ${duracao(viagem.atraso)} de atraso` : '')); };
    let vista = false;
    visivel($('#sem-sinal'), (x) => { vista = x; if (x)
        provar(); });
    setInterval(() => { if (vista && !document.hidden)
        provar(); }, 1000);
    ouvintes.push(provar);
}
{
    const CIDADES = [['GRU', 'São Paulo'], ['GIG', 'Rio'], ['BSB', 'Brasília'], ['CNF', 'BH'], ['SSA', 'Salvador'], ['REC', 'Recife'], ['FOR', 'Fortaleza'], ['NAT', 'Natal'], ['POA', 'Porto Alegre'], ['FLN', 'Floripa'], ['CWB', 'Curitiba'], ['GYN', 'Goiânia'], ['MAO', 'Manaus'], ['BEL', 'Belém']], S = 'http://www.w3.org/2000/svg', rotas = $('#rotas'), carimbos = $('#carimbos'), soma = $('#soma'), lista = $('#cidades');
    let foi = [], tocou = false, mexeu = false, antes = 0;
    const ponto = (p) => [(p.lon - mapa.x0) * mapa.k * 10, (mapa.y0 - p.lat) * 10], el = (t, a) => { const e = document.createElementNS(S, t); for (const [k, x] of Object.entries(a))
        e.setAttribute(k, x); return e; };
    const apagar = botao('apagar', icone('volta'), () => { tocou = mexeu = true; foi.pop(); pintar(); });
    apagar.setAttribute('aria-label', 'Tirar a última cidade');
    const pintar = () => {
        const p = foi.map((s) => V.porSigla[s]);
        let km = 0;
        for (let i = 1; i < p.length; i++)
            km += distancia(p[i - 1], p[i]);
        while (rotas.children.length > Math.max(0, p.length - 1))
            rotas.lastChild.remove();
        for (let i = rotas.children.length + 1; i < p.length; i++) {
            const a = ponto(p[i - 1]), z = ponto(p[i]), dx = z[0] - a[0], dy = z[1] - a[1], q = (i % 2 ? 0.2 : -0.2) * (foi[i] === foi[i - 2] ? -1 : 1), r = el('path', { class: 'ida', d: `M${a}Q${(a[0] + z[0]) / 2 + dy * q} ${(a[1] + z[1]) / 2 - dx * q} ${z}`, pathLength: 1 });
            rotas.append(r);
            if (!calmo)
                r.animate([{ strokeDasharray: '0 1' }, { strokeDasharray: '1 1' }], { duration: 620, easing: 'cubic-bezier(.3,.7,.3,1)' });
        }
        carimbos.replaceChildren(...[...new Set(foi)].map((s) => { const [x, y] = ponto(V.porSigla[s]), g = el('g', {}), t = el('text', x > mapa.w - 44 ? { x: x - 9, y: y - 7, 'text-anchor': 'end' } : { x: x + 9, y: y + 4.5 }); t.textContent = s; g.append(el('circle', { cx: x, cy: y, r: 5 }), t); return g; }));
        $$('button[data-s]', lista).forEach((b) => { const ja = foi.includes(b.dataset.s); b.classList.toggle('foi', ja); b.classList.toggle('aqui', foi.at(-1) === b.dataset.s); if (ja)
            b.setAttribute('aria-label', b.textContent + ', já na rota');
        else
            b.removeAttribute('aria-label'); });
        if (!calmo && foi.length > antes)
            [...carimbos.children].find((g) => g.textContent === foi.at(-1)).animate([{ transform: 'scale(2.4) rotate(-22deg)', opacity: 0 }, { transform: 'scale(.9) rotate(3deg)', opacity: 1, offset: 0.7 }, { transform: 'none', opacity: 1 }], { duration: 300, easing: 'ease-out' });
        antes = foi.length;
        const n = p.length - 1;
        if (n < 1) {
            soma.textContent = p.length ? `Saindo de ${CIDADES.find(([s]) => s === foi[0])?.[1] ?? V.porSigla[foi[0]].nome}. E depois?` : 'Comece pela sua cidade.';
        }
        else {
            const volta = Math.round((km / 40075) * 100);
            soma.replaceChildren(no('strong', '', km.toLocaleString('pt-BR') + ' km'), no('span', '', `em ${n === 1 ? '1 voo' : n + ' voos'}, por ${new Set(foi).size} aeroportos.${n === 1 ? ' O primeiro a gente nunca esquece.' : volta >= 5 ? ` Dá ${volta}% da volta na Terra.` : ''}`));
        }
        apagar.disabled = !foi.length;
    };
    lista.append(...CIDADES.map(([s, c]) => { const b = botao('', c, () => { if (!tocou) {
        foi = [];
        antes = 0;
        rotas.replaceChildren();
        soma.setAttribute('aria-live', 'polite');
    } tocou = mexeu = true; if (foi.at(-1) !== s)
        foi.push(s); pintar(); }); b.dataset.s = s; return no('li', '', b); }), no('li', '', apagar));
    pintar();
    ouvintes.push(() => { const v = viagem.voo, rota = [v?.de.sigla, v?.para.sigla]; if (!viagem.dela || !viagem.digitado || mexeu || String(foi) === String(rota))
        return; tocou = true; foi = rota; antes = 0; rotas.replaceChildren(); $('#passaporte-diz').textContent = 'O seu voo já está no mapa. Voou mais este ano? Toque nas outras cidades, na ordem.'; pintar(); });
    aoVer($('.album'), async () => { for (const s of ['GRU', 'REC', 'BSB', 'POA', 'GRU']) {
        if (tocou)
            return;
        foi.push(s);
        pintar();
        if (!calmo)
            await espera(560);
    } }, 0.35);
}
$('#primeira-vez').addEventListener('click', () => { $('#primeiro-voo').open = true; });
aoVer($('#painel'), () => $$('.telas img').forEach((i) => { i.loading = 'eager'; }), 0.05);
{
    const telas = $('.telas'), ajustar = () => { if (telas.scrollWidth > telas.clientWidth + 4)
        telas.tabIndex = 0;
    else
        telas.removeAttribute('tabindex'); };
    ajustar();
    addEventListener('resize', ajustar);
}
{
    const cena = $('.decolagem');
    $('.botao', cena).addEventListener('click', () => cena.classList.add('foi'));
    document.addEventListener('visibilitychange', () => { if (!document.hidden)
        cena.classList.remove('foi'); });
}
if (android) {
    const m = $('main');
    $$('.pedir').forEach((a) => { a.href = m.dataset.androidPedir; });
    $$('.pedir-nome').forEach((e) => { e.textContent = m.dataset.androidNome; });
    $$('.pedir-diz').forEach((e) => { e.textContent = m.dataset.androidDiz; });
}
function padrao() { return sorteio('GRU', false, agora() + 100 * MIN, 2, ['REC', 'SSA', 'FOR', 'POA', 'BSB', 'NAT']) ?? sorteio('CGH', false, agora(), 14, ['BSB']); }
mudar({ voo: padrao() });
const emDia = () => { if (!document.hidden && !viagem.dela && viagem.voo && agora() >= viagem.voo.chegada + viagem.atraso * MIN)
    mudar({ voo: padrao(), atraso: 0 }); };
setInterval(emDia, 20000);
document.addEventListener('visibilitychange', emDia);
const TITULO = document.title, contarNaAba = () => { const t = agora(), r = viagem.dela && (saida() > t && !viagem.buscar ? saida() : chegadaDita()) - t; document.title = r > 0 ? `${falta(r)} · ${viagem.voo.numero}` : TITULO; };
ouvintes.push(contarNaAba);
setInterval(contarNaAba, 15000);
const pediu = document.documentElement.dataset.pediu;
document.documentElement.dataset.pronta = '1';
if (pediu)
    achar(numero.value);
else if (!lerLink())
    reabrir();
{
    const parte = /^#[a-z-]+$/.test(location.hash) && $(location.hash);
    if (parte && Math.abs(parte.getBoundingClientRect().top - 52) < innerHeight * 1.5)
        requestAnimationFrame(() => parte.scrollIntoView({ behavior: 'instant' }));
}
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.search === '?guardar'))
    navigator.serviceWorker.register('guardar.js').catch(() => { });
