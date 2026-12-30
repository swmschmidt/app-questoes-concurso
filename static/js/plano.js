/* ==========================================================================
   Planos de Estudos — Edital SJP 545/2026 · AOCP
   Serve os dois cargos: ASB 101 (/plano) e Farmacêutico Bioquímico 412
   (/farmaceutico). Lista/filtros de assuntos, drawer de detalhe, progresso,
   anotações, cronograma, guia do edital e (no ASB) atalhos para praticar
   questões por assunto. Persistência: localStorage (sempre, chave por cargo)
   + conta do usuário (quando logado, tabela/API por cargo).
   ========================================================================== */
(function () {
  'use strict';

  // ------------------------------------------------------------------ dados
  const PLANO = JSON.parse(document.getElementById('dados-plano').textContent);
  const RESUMO_PRATICA = JSON.parse((document.getElementById('dados-pratica') || {}).textContent || '{}');
  const BODY = document.body;
  const META = PLANO.meta || {};
  const ROTA_PLANO = BODY.dataset.rotaPlano || '/plano';
  const API_PLANO = (BODY.dataset.apiPlano || '/api/plano').replace(/\/$/, '');
  const CHAVE_ESTADO_LOCAL = BODY.dataset.localKey || META.storage_key || 'aq-asb:plano:v1';
  const EXPORT_APP = BODY.dataset.exportApp || META.export_app || 'Plano de Estudos ASB 101 — Edital 545/2026 (AOCP)';
  const EXPORT_FILE = BODY.dataset.exportFile || META.export_file || 'plano_asb_backup';
  const TEM_PRATICA = BODY.dataset.temPratica === '1' && Object.keys(RESUMO_PRATICA).length > 0;
  const INTERVALOS_REVISAO = { 1: 1, 2: 3, 3: 7, 4: 15, 5: 30 };
  const INTERVALO_REVISAO_PADRAO = 7;

  const TOPICOS = PLANO.topicos;
  const POR_ID = Object.fromEntries(TOPICOS.map((t) => [t.id, t]));
  const SEMANAS = PLANO.cronograma.semanas;
  const GUIA = PLANO.guia;
  const TEM_GAPS = TOPICOS.some((t) => t.faixa === 'gap');

  const STATUS_LABEL = { nao_estudado: 'Não estudado', estudando: 'Estudando', estudado: 'Estudado' };
  const STATUS_ORDEM = ['nao_estudado', 'estudando', 'estudado'];
  const CONF_LABEL = ['Sem avaliação', 'Não entendi', 'Pouco', 'Mais ou menos', 'Bem', 'Domino'];
  const FAIXAS = [
    { id: 'A', nome: 'Tier A', classe: 'a' },
    { id: 'B', nome: 'Tier B', classe: 'b' },
    { id: 'C', nome: 'Tier C', classe: 'c' },
    ...(TEM_GAPS ? [{ id: 'gap', nome: 'Sem questão AOCP', classe: 'gap' }] : []),
    { id: 'basica', nome: 'Básicas', classe: 'basica' },
  ];
  const FAIXA_BADGE = { A: 'Tier A', B: 'Tier B', C: 'Tier C', gap: 'Sem questão AOCP', basica: 'Básica' };
  const CORES = {
    A: { cor: '#12805c', bg: '#e6f5ee', txt: '#0c6146' },
    B: { cor: '#b26a00', bg: '#fdf3df', txt: '#865000' },
    C: { cor: '#5b7285', bg: '#eef2f5', txt: '#42576a' },
    gap: { cor: '#7b4bb5', bg: '#f4eefb', txt: '#5d3590' },
    basica: { cor: '#2563eb', bg: '#e9f0fe', txt: '#1d4fc4' },
  };

  function hojeLocalISO() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  function carregarEstadoLocal() {
    let salvo = {};
    try { salvo = JSON.parse(window.localStorage.getItem(CHAVE_ESTADO_LOCAL) || '{}') || {}; } catch (e) { salvo = {}; }
    const progresso = {};
    const anotacoes = {};
    const itens = {};
    Object.keys(salvo.progresso || {}).forEach((tid) => {
      const p = salvo.progresso[tid];
      if (POR_ID[tid] && p && typeof p === 'object') progresso[tid] = p;
    });
    Object.keys(salvo.anotacoes || {}).forEach((tid) => {
      const a = salvo.anotacoes[tid];
      if (POR_ID[tid] && a && typeof a.texto === 'string' && a.texto.trim()) anotacoes[tid] = a;
    });
    Object.keys(salvo.subassuntos || {}).forEach((tid) => {
      const mapa = salvo.subassuntos[tid];
      if (!POR_ID[tid] || !mapa || typeof mapa !== 'object') return;
      const limpo = {};
      Object.keys(mapa).forEach((iid) => {
        const r = mapa[iid];
        if (r && typeof r === 'object' && typeof r.estudado === 'boolean') {
          limpo[iid] = { estudado: r.estudado, atualizado_em: r.atualizado_em || '' };
        }
      });
      if (Object.keys(limpo).length) itens[tid] = limpo;
    });
    return { progresso, anotacoes, subassuntos: itens };
  }

  const estado = Object.assign(carregarEstadoLocal(), { hoje: hojeLocalISO() });

  const filtros = {
    busca: '', faixa: 'todas', grupo: 'todos', status: 'todos',
    confianca: 'todas', anotacao: false, ordem: 'prioridade',
  };

  let abaAtiva = 'assuntos';
  let drawerAberto = null;
  let drawerNav = { ids: [], index: -1 };
  let listaRenderizada = [];

  // ------------------------------------------------------------------ util
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function norm(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  }
  function fmtPct(n) {
    return Number(n || 0).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  }
  function fmtNum(n) {
    return Number(n || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  }
  function fmtData(iso) {
    if (!iso) return '—';
    const [a, m, d] = String(iso).slice(0, 10).split('-');
    return `${d}/${m}/${a}`;
  }
  function fmtDataCurta(iso) {
    if (!iso) return '—';
    const [, m, d] = String(iso).slice(0, 10).split('-');
    return `${d}/${m}`;
  }
  function fmtHora(iso) {
    if (!iso || iso.length < 16) return '';
    return String(iso).slice(11, 16);
  }
  function enriquecerProgresso(p) {
    if (!p) return { status: 'nao_estudado', confianca: 0 };
    const q = Object.assign({ status: 'nao_estudado', confianca: 0 }, p);
    q.proxima_revisao = null;
    q.revisao_status = null;
    q.dias_para_revisao = null;
    const baseIso = q.revisado_em || q.estudado_em || q.atualizado_em;
    if (q.status === 'estudado' && baseIso) {
      const base = new Date(String(baseIso).slice(0, 10) + 'T00:00:00');
      if (!Number.isNaN(base.getTime())) {
        const dias = INTERVALOS_REVISAO[Number(q.confianca) || 0] || INTERVALO_REVISAO_PADRAO;
        const prox = new Date(base.getTime());
        prox.setDate(prox.getDate() + dias);
        const hoje = new Date(estado.hoje + 'T00:00:00');
        const diff = Math.round((prox.getTime() - hoje.getTime()) / 86400000);
        const iso = `${prox.getFullYear()}-${String(prox.getMonth() + 1).padStart(2, '0')}-${String(prox.getDate()).padStart(2, '0')}`;
        q.proxima_revisao = iso;
        q.dias_para_revisao = diff;
        q.revisao_status = diff < 0 ? 'atrasada' : (diff === 0 ? 'hoje' : 'ok');
      }
    }
    return q;
  }
  function getProg(tid) {
    return enriquecerProgresso(estado.progresso[tid]);
  }
  function getNota(tid) {
    const a = estado.anotacoes[tid];
    return a && a.texto ? a.texto : '';
  }
  function itensEstudaveis(t) {
    return t.subassuntos || [];
  }
  function itemEstudado(tid, itemId) {
    const r = (estado.subassuntos[tid] || {})[itemId];
    return !!(r && r.estudado);
  }
  function contarItens(t) {
    const itens = itensEstudaveis(t);
    const est = estado.subassuntos[t.id] || {};
    const feitos = itens.filter((it) => est[it.id] && est[it.id].estudado).length;
    return { feitos, total: itens.length };
  }
  function estaVencida(p) {
    return p && p.status === 'estudado' && (p.revisao_status === 'atrasada' || p.revisao_status === 'hoje');
  }
  function tsAtualizacao(tid) {
    const cands = [];
    const p = estado.progresso[tid];
    const a = estado.anotacoes[tid];
    if (p && p.atualizado_em) cands.push(Date.parse(p.atualizado_em) || 0);
    if (a && a.atualizado_em) cands.push(Date.parse(a.atualizado_em) || 0);
    Object.values(estado.subassuntos[tid] || {}).forEach((r) => {
      if (r && r.atualizado_em) cands.push(Date.parse(r.atualizado_em) || 0);
    });
    return Math.max(0, ...cands);
  }

  // índice de busca (texto visível de cada assunto)
  const HAYSTACK = {};
  (function montarIndice() {
    const tmp = document.createElement('div');
    TOPICOS.forEach((t) => {
      let txt = [t.id, t.nome, t.apelido, t.grupo, t.resumo, t.texto_edital || '', FAIXA_BADGE[t.faixa] || ''].join(' ');
      try {
        tmp.innerHTML = t.blocos.map((b) => b.html).join(' ') + (t.como_cobra_html || '') + (t.pratica_html || '');
        txt += ' ' + tmp.textContent;
      } catch (e) { /* ignora */ }
      HAYSTACK[t.id] = norm(txt);
    });
  })();

  // ------------------------------------------------------------------ persistência (local + conta)
  let syncTimer = null;
  let syncEmAndamento = false;
  let syncPendente = false;
  let alteracaoPendente = false;
  let usuarioAtual = null;

  function estadoParaSalvar() {
    const progresso = {};
    Object.keys(estado.progresso).forEach((tid) => {
      const p = estado.progresso[tid];
      if (!POR_ID[tid] || !p) return;
      progresso[tid] = {
        topico_id: tid,
        status: p.status || 'nao_estudado',
        confianca: Number(p.confianca) || 0,
        estudado_em: p.estudado_em || null,
        revisado_em: p.revisado_em || null,
        atualizado_em: p.atualizado_em || new Date().toISOString(),
      };
    });
    const anotacoes = {};
    Object.keys(estado.anotacoes).forEach((tid) => {
      const a = estado.anotacoes[tid];
      if (!POR_ID[tid] || !a || !a.texto) return;
      anotacoes[tid] = {
        texto: a.texto,
        criado_em: a.criado_em || a.atualizado_em,
        atualizado_em: a.atualizado_em || a.criado_em,
      };
    });
    const itens = {};
    Object.keys(estado.subassuntos || {}).forEach((tid) => {
      if (!POR_ID[tid]) return;
      const mapa = estado.subassuntos[tid] || {};
      const limpo = {};
      Object.keys(mapa).forEach((iid) => {
        const r = mapa[iid];
        if (!r || typeof r.estudado !== 'boolean') return;
        limpo[iid] = { estudado: r.estudado, atualizado_em: r.atualizado_em || new Date().toISOString() };
      });
      if (Object.keys(limpo).length) itens[tid] = limpo;
    });
    return { progresso, anotacoes, subassuntos: itens };
  }

  function salvarEstadoLocal() {
    try {
      window.localStorage.setItem(CHAVE_ESTADO_LOCAL, JSON.stringify(estadoParaSalvar()));
    } catch (e) { /* modo privado: mantém em memória */ }
  }

  function definirSyncStatus(texto, classe) {
    const el = $('#syncStatus');
    if (!el) return;
    el.textContent = texto;
    el.className = 'sync-status' + (classe ? ' ' + classe : '');
  }

  function statusConta() {
    if (usuarioAtual) {
      definirSyncStatus(`☁ ${usuarioAtual.nome || usuarioAtual.email} · sincronizado`, 'conta');
    } else {
      definirSyncStatus('💾 Salvo neste navegador · clique para entrar e sincronizar');
    }
  }

  function agendarSync() {
    if (!usuarioAtual || !window.AQAuth || !window.AQAuth.autenticado()) return;
    alteracaoPendente = true;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      syncTimer = null;
      enviarEstadoServidor();
    }, 900);
  }

  async function enviarEstadoServidor() {
    if (!usuarioAtual || !window.AQAuth || !window.AQAuth.autenticado()) return false;
    if (syncEmAndamento) { syncPendente = true; return false; }
    syncEmAndamento = true;
    try {
      await window.AQAuth.pedirJson(`${API_PLANO}/estado`, { method: 'PUT', corpo: estadoParaSalvar() });
      alteracaoPendente = false;
      statusConta();
      return true;
    } catch (e) {
      if (e && (e.status === 401 || e.status === 403)) {
        usuarioAtual = null;
        definirSyncStatus('💾 Salvo neste navegador · clique para entrar e sincronizar');
      } else {
        definirSyncStatus('⚠ Salvo neste navegador · sincronização pendente', 'pendente');
      }
      return false;
    } finally {
      syncEmAndamento = false;
      if (syncPendente) {
        syncPendente = false;
        if (usuarioAtual) {
          clearTimeout(syncTimer);
          syncTimer = setTimeout(() => { syncTimer = null; enviarEstadoServidor(); }, 400);
        }
      }
    }
  }

  function ts(valor) {
    const n = Date.parse(valor || '');
    return Number.isFinite(n) ? n : 0;
  }

  async function sincronizarAoEntrar() {
    if (!usuarioAtual) return;
    let remoto = { progresso: {}, anotacoes: {}, subassuntos: {} };
    try {
      remoto = (await window.AQAuth.pedirJson(`${API_PLANO}/estado`)) || {};
    } catch (e) {
      if (e && (e.status === 401 || e.status === 403)) {
        usuarioAtual = null;
        statusConta();
        return;
      }
      definirSyncStatus('⚠ Salvo neste navegador · sincronização pendente', 'pendente');
      return;
    }
    const local = estadoParaSalvar();
    const progresso = {};
    const anotacoes = {};
    const idsP = new Set([...Object.keys(remoto.progresso || {}), ...Object.keys(local.progresso)]);
    idsP.forEach((tid) => {
      if (!POR_ID[tid]) return;
      const a = (remoto.progresso || {})[tid];
      const b = local.progresso[tid];
      if (!a) { progresso[tid] = b; return; }
      if (!b) { progresso[tid] = a; return; }
      progresso[tid] = ts(b.atualizado_em) >= ts(a.atualizado_em) ? b : a;
    });
    const idsA = new Set([...Object.keys(remoto.anotacoes || {}), ...Object.keys(local.anotacoes)]);
    idsA.forEach((tid) => {
      if (!POR_ID[tid]) return;
      const a = (remoto.anotacoes || {})[tid];
      const b = local.anotacoes[tid];
      if (!a || !a.texto) { if (b && b.texto) anotacoes[tid] = b; return; }
      if (!b || !b.texto) { anotacoes[tid] = a; return; }
      anotacoes[tid] = ts(b.atualizado_em) >= ts(a.atualizado_em) ? b : a;
    });
    const itens = {};
    const idsI = new Set([...Object.keys(remoto.subassuntos || {}), ...Object.keys(local.subassuntos || {})]);
    idsI.forEach((tid) => {
      if (!POR_ID[tid]) return;
      const a = (remoto.subassuntos || {})[tid] || {};
      const b = (local.subassuntos || {})[tid] || {};
      const chaves = new Set([...Object.keys(a), ...Object.keys(b)]);
      const mapa = {};
      chaves.forEach((iid) => {
        const ra = a[iid];
        const rb = b[iid];
        if (!ra) { if (rb) mapa[iid] = rb; return; }
        if (!rb) { mapa[iid] = ra; return; }
        mapa[iid] = ts(rb.atualizado_em) >= ts(ra.atualizado_em) ? rb : ra;
      });
      if (Object.keys(mapa).length) itens[tid] = mapa;
    });
    estado.progresso = progresso;
    estado.anotacoes = anotacoes;
    estado.subassuntos = itens;
    salvarEstadoLocal();
    renderAssuntos();
    if (abaAtiva === 'cronograma') renderCronograma();
    if (drawerAberto) {
      renderBlocoProgresso(drawerAberto);
      atualizarRoteiroUI(drawerAberto);
      atualizarBadgeStatusDrawer(drawerAberto);
      atualizarRodapeDrawer();
    }
    const remotoNormalizado = {
      progresso: remoto.progresso || {},
      anotacoes: remoto.anotacoes || {},
      subassuntos: remoto.subassuntos || {},
    };
    const mudou = JSON.stringify(remotoNormalizado) !== JSON.stringify({ progresso, anotacoes, subassuntos: itens });
    if (mudou) {
      alteracaoPendente = true;
      await enviarEstadoServidor();
    } else {
      statusConta();
    }
  }

  async function iniciarContaPlano() {
    if (!window.AQAuth) return;
    try {
      const autenticado = await window.AQAuth.iniciar();
      if (autenticado) {
        usuarioAtual = window.AQAuth.usuario();
        await sincronizarAoEntrar();
        return;
      }
    } catch (e) { /* segue como visitante */ }
    usuarioAtual = null;
    statusConta();
  }

  function exportarBackup() {
    const dados = estadoParaSalvar();
    const payload = {
      app: EXPORT_APP,
      exportado_em: new Date().toISOString(),
      progresso: dados.progresso,
      anotacoes: dados.anotacoes,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${EXPORT_FILE}_${estado.hoje.replace(/-/g, '')}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    toast('Backup do plano exportado.');
  }

  // ------------------------------------------------------------------ toast
  let toastTimer = null;
  function toast(msg, erro) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.toggle('erro', !!erro);
    el.classList.add('visivel');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('visivel'), 2800);
  }

  // ------------------------------------------------------------------ estatísticas
  function calcularStats() {
    const s = {
      total: TOPICOS.length, estudados: 0, estudando: 0, naoEstudados: 0,
      anotacoes: 0, avaliados: 0, somaConf: 0, pendentes: 0, porFaixa: {},
    };
    TOPICOS.forEach((t) => {
      const p = getProg(t.id);
      if (p.status === 'estudado') s.estudados += 1;
      else if (p.status === 'estudando') s.estudando += 1;
      else s.naoEstudados += 1;
      if (p.confianca > 0) { s.avaliados += 1; s.somaConf += p.confianca; }
      if (getNota(t.id)) s.anotacoes += 1;
      if (estaVencida(p)) s.pendentes += 1;
      if (!s.porFaixa[t.faixa]) s.porFaixa[t.faixa] = { total: 0, estudados: 0 };
      s.porFaixa[t.faixa].total += 1;
      if (p.status === 'estudado') s.porFaixa[t.faixa].estudados += 1;
    });
    s.pct = s.total ? Math.round((s.estudados / s.total) * 100) : 0;
    s.dominio = s.avaliados ? s.somaConf / s.avaliados : 0;
    return s;
  }

  function proximoTopico() {
    const porPrioridade = TOPICOS.slice().sort((a, b) => a.prioridade - b.prioridade);
    return porPrioridade.find((t) => getProg(t.id).status === 'estudando')
      || porPrioridade.find((t) => getProg(t.id).status !== 'estudado') || null;
  }
  function primeiroPendente() {
    const porPrioridade = TOPICOS.slice().sort((a, b) => a.prioridade - b.prioridade);
    return porPrioridade.find((t) => estaVencida(getProg(t.id))) || null;
  }

  // ------------------------------------------------------------------ resumo
  function renderResumo() {
    const s = calcularStats();
    $('#tpPct').textContent = s.pct + '%';
    $('#tpTxt').textContent = `${s.estudados} de ${s.total} estudados`;
    $('#tpBar').style.width = s.pct + '%';

    const prox = proximoTopico();
    const pend = primeiroPendente();
    const cards = [];

    cards.push(`
      <div class="r-card">
        <div class="rotulo">Progresso geral</div>
        <div class="r-progresso">
          <div class="anel" style="--p:${s.pct}%"><b>${s.pct}%</b></div>
          <div class="txt">
            <b>${s.estudados} de ${s.total} assuntos estudados</b>
            <span>${s.estudando} em andamento · ${s.naoEstudados} não estudados</span>
          </div>
        </div>
      </div>`);

    if (pend) {
      cards.push(`
        <div class="r-card alerta">
          <div class="rotulo">Revisão pendente</div>
          <p class="destaque">${esc(pend.id)} · ${esc(pend.apelido)}</p>
          <p class="mini">${getProg(pend.id).revisao_status === 'atrasada' ? 'Revisão atrasada — vale a pena revisar hoje.' : 'Revisão sugerida para hoje.'}</p>
          <button class="btn btn-mini btn-primario" type="button" data-acao-topo="abrir" data-id="${pend.id}">Revisar agora →</button>
        </div>`);
    } else if (prox) {
      const p = getProg(prox.id);
      const ehEstudando = p.status === 'estudando';
      cards.push(`
        <div class="r-card">
          <div class="rotulo">${ehEstudando ? 'Continuar de onde parei' : 'Próximo passo sugerido'}</div>
          <p class="destaque">${esc(prox.id)} · ${esc(prox.apelido)}</p>
          <p class="mini">${ehEstudando ? 'Você deixou este assunto como “Estudando”.' : (prox.tipo === 'especifico' ? `${FAIXA_BADGE[prox.faixa]} · ${prox.q ? prox.q + ' questões AOCP' : 'item do Anexo III'}` : `${FAIXA_BADGE[prox.faixa]} · ${prox.q_edital} questões no edital`)}</p>
          <button class="btn btn-mini btn-primario" type="button" data-acao-topo="abrir" data-id="${prox.id}">${ehEstudando ? 'Continuar estudando →' : 'Começar agora →'}</button>
        </div>`);
    } else {
      cards.push(`
        <div class="r-card">
          <div class="rotulo">Próximo passo</div>
          <p class="destaque">Todos os ${TOPICOS.length} assuntos foram marcados como estudados 🎉</p>
          <p class="mini">Continue revisando os tópicos com revisão pendente e refaça os simulados.</p>
          <button class="btn btn-mini" type="button" data-acao-topo="aba" data-aba="cronograma">Ver cronograma →</button>
        </div>`);
    }

    cards.push(`
      <div class="r-card">
        <div class="rotulo">Revisões</div>
        <div class="num-grande">${s.pendentes} <small>${s.pendentes === 1 ? 'assunto para revisar' : 'assuntos para revisar'}</small></div>
        <p class="mini">${s.pendentes ? 'Hoje ou atrasadas, conforme sua confiança.' : 'Nenhuma revisão pendente no momento.'}</p>
        <button class="btn btn-mini" type="button" data-acao-topo="filtrar-revisao">Ver revisão pendente</button>
      </div>`);

    cards.push(`
      <div class="r-card">
        <div class="rotulo">Domínio e anotações</div>
        <div class="num-grande">${s.avaliados ? s.dominio.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '—'} <small>/ 5 de domínio médio</small></div>
        <p class="mini">${s.anotacoes} ${s.anotacoes === 1 ? 'assunto com anotação' : 'assuntos com anotação'} · ${s.avaliados} ${s.avaliados === 1 ? 'avaliado' : 'avaliados'}</p>
        <button class="btn btn-mini" type="button" data-acao-topo="filtrar-anotacao">Ver com anotação</button>
      </div>`);

    $('#resumoTopo').innerHTML = cards.join('');
  }

  function renderFaixas() {
    const s = calcularStats();
    $('#faixasResumo').innerHTML = FAIXAS.map((f) => {
      const d = s.porFaixa[f.id] || { total: 0, estudados: 0 };
      const pct = d.total ? Math.round((d.estudados / d.total) * 100) : 0;
      const ativa = filtros.faixa === f.id;
      return `
        <button class="faixa-mini ${f.classe} ${ativa ? 'ativa' : ''}" type="button" data-faixa="${f.id}" title="Filtrar por ${esc(f.nome)}" aria-pressed="${ativa}">
          <span class="fm-topo">${esc(f.nome)} <span>${d.estudados}/${d.total}</span></span>
          <span class="barra"><i style="width:${pct}%"></i></span>
        </button>`;
    }).join('');
  }

  // ------------------------------------------------------------------ filtros / ordenação
  function passaFiltro(t) {
    const p = getProg(t.id);
    if (filtros.faixa !== 'todas' && t.faixa !== filtros.faixa) return false;
    if (filtros.grupo !== 'todos' && t.grupo !== filtros.grupo) return false;
    if (filtros.status === 'revisao') {
      if (!estaVencida(p)) return false;
    } else if (filtros.status !== 'todos' && (p.status || 'nao_estudado') !== filtros.status) return false;
    if (filtros.confianca !== 'todas') {
      const c = p.confianca || 0;
      if (filtros.confianca === 'sem' && c !== 0) return false;
      if (filtros.confianca === 'baixa' && !(c >= 1 && c <= 2)) return false;
      if (filtros.confianca === 'media' && c !== 3) return false;
      if (filtros.confianca === 'alta' && !(c >= 4)) return false;
    }
    if (filtros.anotacao && !getNota(t.id)) return false;
    if (filtros.busca) {
      const termos = norm(filtros.busca).split(/\s+/).filter(Boolean);
      const hay = HAYSTACK[t.id] || '';
      if (!termos.every((w) => hay.includes(w))) return false;
    }
    return true;
  }

  function comparar(a, b) {
    const pa = getProg(a.id), pb = getProg(b.id);
    switch (filtros.ordem) {
      case 'edital': return a.ordem_edital - b.ordem_edital;
      case 'incidencia': return ((b.q || -1) - (a.q || -1)) || (a.prioridade - b.prioridade);
      case 'nome': return a.nome.localeCompare(b.nome, 'pt-BR');
      case 'confianca': return ((pb.confianca || 0) - (pa.confianca || 0)) || (a.prioridade - b.prioridade);
      case 'recentes': return (tsAtualizacao(b.id) - tsAtualizacao(a.id)) || (a.prioridade - b.prioridade);
      default: return a.prioridade - b.prioridade;
    }
  }

  function filtrarOrdenar() {
    return TOPICOS.filter(passaFiltro).sort(comparar);
  }

  function temFiltroAtivo() {
    return filtros.busca !== '' || filtros.faixa !== 'todas' || filtros.grupo !== 'todos' ||
      filtros.status !== 'todos' || filtros.confianca !== 'todas' || filtros.anotacao || filtros.ordem !== 'prioridade';
  }

  function sincronizarControles() {
    $('#fBusca').value = filtros.busca;
    $('#fBuscaLimpar').hidden = !filtros.busca;
    $('#fFaixa').value = filtros.faixa;
    $('#fGrupo').value = filtros.grupo;
    $('#fStatus').value = filtros.status;
    $('#fConfianca').value = filtros.confianca;
    $('#fOrdem').value = filtros.ordem;
    $('#fAnotacao').checked = filtros.anotacao;
    $$('#chipsRapidos .chip-f').forEach((b) => {
      const a = b.dataset.atalho;
      const ativo =
        (a === 'tierA' && filtros.faixa === 'A') ||
        (a === 'naoEstudados' && filtros.status === 'nao_estudado' && filtros.faixa === 'todas') ||
        (a === 'revisar' && filtros.status === 'revisao') ||
        (a === 'gaps' && filtros.faixa === 'gap') ||
        (a === 'basicas' && filtros.faixa === 'basica') ||
        (a === 'comAnotacao' && filtros.anotacao);
      b.classList.toggle('ativo', !!ativo);
    });
  }

  function mostrarContagem(lista) {
    const total = TOPICOS.length;
    const partes = [];
    if (filtros.faixa !== 'todas') partes.push(FAIXA_BADGE[filtros.faixa] || filtros.faixa);
    if (filtros.grupo !== 'todos') partes.push(filtros.grupo);
    if (filtros.status !== 'todos') partes.push(filtros.status === 'revisao' ? 'revisão pendente' : STATUS_LABEL[filtros.status].toLowerCase());
    if (filtros.confianca !== 'todas') partes.push('confiança: ' + ({ sem: 'sem avaliação', baixa: 'baixa', media: 'média', alta: 'alta' }[filtros.confianca]));
    if (filtros.anotacao) partes.push('com anotação');
    if (filtros.busca) partes.push(`busca: “${filtros.busca}”`);
    const extra = partes.length ? ` <span style="opacity:.8">· ${esc(partes.join(' + '))}</span>` : '';
    $('#resultadoInfo').innerHTML = `Mostrando <strong>${lista.length}</strong> de ${total} assuntos${extra}`;
  }

  // ------------------------------------------------------------------ cards
  function metaCard(t) {
    if (t.tipo === 'basico') {
      return `<b>${t.q_edital} questões no edital</b> · ${t.pontos} pontos · ${t.q_corpus_aocp} questões AOCP no histórico`;
    }
    if (t.q > 0) {
      return `<b>${t.q} ${t.q === 1 ? 'questão AOCP' : 'questões AOCP'}</b> · ${fmtPct(t.pct)}% das específicas · ${t.provas} ${t.provas === 1 ? 'prova' : 'provas'}`;
    }
    return `<b>Sem questão direta no corpus AOCP</b> · ${t.sec} ${t.sec === 1 ? 'correspondência secundária' : 'correspondências secundárias'}`;
  }

  function confDotsHTML(t) {
    const c = getProg(t.id).confianca || 0;
    if (!c) return '';
    let dots = '';
    for (let i = 1; i <= 5; i++) dots += `<i class="${i <= c ? 'on' : ''}"></i>`;
    return `<span class="conf-dots" title="Confiança: ${c}/5 — ${CONF_LABEL[c]}">${dots}<span class="conf-txt">${CONF_LABEL[c]}</span></span>`;
  }

  function cardHTML(t) {
    const p = getProg(t.id);
    const status = p.status || 'nao_estudado';
    const nota = getNota(t.id);
    const vencida = estaVencida(p);
    const roteiroProg = contarItens(t);
    const tags = [];
    const dots = confDotsHTML(t);
    if (dots) tags.push(dots);
    if (nota) tags.push('<span class="tag tag-nota">📝 Anotação</span>');
    if (roteiroProg.total > 0) {
      tags.push(`<span class="tag tag-itens" title="Sub-assuntos marcados como estudados">📋 ${roteiroProg.feitos}/${roteiroProg.total} sub-assuntos</span>`);
    }
    tags.push(`<span class="tag">🔗 ${t.fontes.length} ${t.fontes.length === 1 ? 'fonte' : 'fontes'}</span>`);
    if (status === 'estudado' && p.proxima_revisao && !vencida) tags.push(`<span class="tag">🔁 revisar em ${fmtDataCurta(p.proxima_revisao)}</span>`);

    let btnCls = '', btnLabel = 'Marcar estudado', btnTitle = 'Marcar como estudado';
    if (status === 'estudado') { btnCls = 'feito'; btnLabel = '✓ Estudado'; btnTitle = 'Clique para desmarcar como estudado'; }
    else if (status === 'estudando') { btnCls = 'fazendo'; btnLabel = '◐ Estudando'; btnTitle = 'Clique para marcar como estudado'; }

    let badgeVenc = '';
    if (vencida) {
      badgeVenc = p.revisao_status === 'atrasada'
        ? '<span class="badge badge-revisao">Revisão atrasada</span>'
        : '<span class="badge badge-revisao">Revisar hoje</span>';
    }

    return `
      <article class="card-assunto" data-id="${t.id}" data-faixa="${t.faixa}" tabindex="0" aria-label="${esc(t.id + ' — ' + t.nome)}">
        <div class="card-topo">
          <span class="id-assunto">${esc(t.id)}</span>
          <span class="badge badge-faixa">${esc(FAIXA_BADGE[t.faixa] || '')}</span>
          ${badgeVenc}
          <span class="badge badge-status st-${status}">${STATUS_LABEL[status]}</span>
        </div>
        <h3>${esc(t.nome)}</h3>
        <p class="card-meta">${metaCard(t)}</p>
        <p class="card-resumo">${esc(t.resumo)}</p>
        <div class="card-tags">${tags.join('')}</div>
        <div class="card-acoes">
          <button class="btn btn-mini btn-estudar ${btnCls}" type="button" data-acao="estudar" title="${btnTitle}">${btnLabel}</button>
          <button class="btn btn-mini btn-abrir" type="button" data-acao="abrir">Abrir →</button>
        </div>
      </article>`;
  }

  function renderLista() {
    const lista = filtrarOrdenar();
    listaRenderizada = lista;
    mostrarContagem(lista);
    const cont = $('#listaAssuntos');
    if (!lista.length) {
      cont.innerHTML = '';
      $('#vazioAssuntos').hidden = false;
      return;
    }
    $('#vazioAssuntos').hidden = true;
    cont.innerHTML = lista.map(cardHTML).join('');
  }

  function renderAssuntos() {
    sincronizarControles();
    renderResumo();
    renderFaixas();
    renderLista();
  }

  // ------------------------------------------------------------------ progresso / ações
  const emAndamento = new Set();
  async function setProgresso(tid, patch, opts) {
    if (emAndamento.has(tid)) return false;
    emAndamento.add(tid);
    try {
      if (!POR_ID[tid]) throw new Error('Assunto não encontrado.');
      const atual = estado.progresso[tid] || { status: 'nao_estudado', confianca: 0 };
      const status = patch.status !== undefined ? patch.status : (atual.status || 'nao_estudado');
      if (!STATUS_ORDEM.includes(status)) throw new Error('Status inválido.');
      let confianca = patch.confianca !== undefined ? Number(patch.confianca) : (Number(atual.confianca) || 0);
      if (!Number.isInteger(confianca) || confianca < 0 || confianca > 5) {
        throw new Error('Confiança deve ser um número inteiro de 0 a 5.');
      }
      const agora = new Date().toISOString();
      let estudado_em = atual.estudado_em || null;
      let revisado_em = atual.revisado_em || null;
      if (status === 'estudado') {
        if (atual.status !== 'estudado' || !estudado_em) { estudado_em = agora; revisado_em = null; }
      } else {
        estudado_em = null;
        revisado_em = null;
      }
      estado.progresso[tid] = { topico_id: tid, status, confianca, estudado_em, revisado_em, atualizado_em: agora };
      salvarEstadoLocal();
      agendarSync();
      aposMudancaEstado(tid);
      if (!opts || !opts.silencioso) {
        const p = getProg(tid);
        if (patch.status) toast(`${tid} · ${STATUS_LABEL[p.status]}`);
        else if (patch.confianca !== undefined) toast(p.confianca ? `Confiança em ${tid}: ${p.confianca}/5 — ${CONF_LABEL[p.confianca]}` : `Avaliação de ${tid} removida`);
      }
      return true;
    } catch (e) {
      toast(e.message, true);
      return false;
    } finally {
      emAndamento.delete(tid);
    }
  }

  async function toggleEstudadoRapido(tid) {
    const p = getProg(tid);
    if (p.status === 'estudado') {
      await setProgresso(tid, { status: 'nao_estudado', confianca: 0 });
    } else {
      await setProgresso(tid, { status: 'estudado' });
    }
  }

  async function registrarRevisao(tid) {
    const atual = estado.progresso[tid];
    if (!atual || atual.status !== 'estudado') {
      toast("Marque o assunto como 'Estudado' antes de registrar uma revisão.", true);
      return;
    }
    const agora = new Date().toISOString();
    estado.progresso[tid] = Object.assign({}, atual, { revisado_em: agora, atualizado_em: agora });
    salvarEstadoLocal();
    agendarSync();
    aposMudancaEstado(tid);
    toast(`Revisão de ${tid} registrada hoje`);
  }

  function atualizarBadgeStatusDrawer(tid) {
    if (drawerAberto !== tid) return;
    const badge = $('#drawerTags .badge-status');
    if (!badge) return;
    const status = getProg(tid).status || 'nao_estudado';
    badge.textContent = STATUS_LABEL[status] || status;
    badge.className = 'badge badge-status st-' + status;
  }

  function atualizarRoteiroUI(tid) {
    if (drawerAberto !== tid) return;
    $$('#drawerCorpo [data-secao-roteiro]').forEach((secEl) => {
      const checks = Array.from(secEl.querySelectorAll('input[data-item-check]'));
      const total = checks.length;
      const feitos = checks.filter((chk) => itemEstudado(tid, chk.dataset.itemCheck)).length;
      checks.forEach((chk) => {
        const feito = itemEstudado(tid, chk.dataset.itemCheck);
        chk.checked = feito;
        const card = chk.closest('.item-estudo');
        if (card) card.classList.toggle('feito', feito);
      });
      const prog = secEl.querySelector('.roteiro-prog');
      if (prog) prog.innerHTML = `<b>${feitos}</b> de ${total} ${total === 1 ? 'sub-assunto estudado' : 'sub-assuntos estudados'}`;
      const barra = secEl.querySelector('.roteiro-barra i');
      if (barra) barra.style.width = (total ? Math.round((feitos / total) * 100) : 0) + '%';
    });
  }

  function marcarItemEstudado(tid, itemId, estudado) {
    const t = POR_ID[tid];
    if (!t) return;
    const agora = new Date().toISOString();
    if (!estado.subassuntos[tid]) estado.subassuntos[tid] = {};
    estado.subassuntos[tid][itemId] = { estudado: !!estudado, atualizado_em: agora };
    salvarEstadoLocal();
    agendarSync();
    atualizarRoteiroUI(tid);
    const { feitos, total } = contarItens(t);
    const p = estado.progresso[tid] || { status: 'nao_estudado', confianca: 0 };
    if (total > 0 && feitos === total && p.status !== 'estudado') {
      estado.progresso[tid] = {
        topico_id: tid,
        status: 'estudado',
        confianca: Number(p.confianca) || 0,
        estudado_em: agora,
        revisado_em: null,
        atualizado_em: agora,
      };
      salvarEstadoLocal();
      agendarSync();
      aposMudancaEstado(tid);
      toast(`Todos os ${total} sub-assuntos estudados — ${tid} marcado como Estudado`);
    } else if (!estudado && p.status === 'estudado' && total > 0) {
      estado.progresso[tid] = {
        topico_id: tid,
        status: 'estudando',
        confianca: Number(p.confianca) || 0,
        estudado_em: null,
        revisado_em: null,
        atualizado_em: agora,
      };
      salvarEstadoLocal();
      agendarSync();
      aposMudancaEstado(tid);
      toast(`${tid} · Estudando (sub-assunto desmarcado)`);
    } else {
      aposMudancaEstado(tid);
    }
  }

  function aposMudancaEstado(tid) {
    renderResumo();
    renderFaixas();
    renderLista();
    if (abaAtiva === 'cronograma') renderCronograma();
    if (drawerAberto) {
      if (tid === drawerAberto) {
        renderBlocoProgresso(tid);
        atualizarBadgeStatusDrawer(tid);
      }
      atualizarRodapeDrawer();
    }
  }

  // ------------------------------------------------------------------ drawer
  function corDrawer(t) {
    const c = CORES[t.faixa] || CORES.C;
    const d = $('#drawer');
    d.style.setProperty('--cor-faixa', c.cor);
    d.style.setProperty('--bg-faixa', c.bg);
    d.style.setProperty('--txt-faixa', c.txt);
  }

  function metricasDetalhe(t) {
    const itens = [];
    if (t.tipo === 'basico') {
      itens.push([t.q_edital, 'questões no edital']);
      itens.push([t.pontos, 'pontos']);
      itens.push([t.q_corpus_aocp, 'questões AOCP (histórico)']);
      itens.push([t.q_reserva, 'reserva (outras bancas)']);
    } else {
      itens.push([t.q, 'questões AOCP']);
      if (t.q > 0) {
        itens.push([fmtPct(t.pct) + '%', 'das específicas']);
        itens.push([t.sec, 'corresp. secundárias']);
        itens.push([t.provas, t.provas === 1 ? 'prova' : 'provas']);
        if (t.anos.length) itens.push([t.anos.map((a) => a.slice(2)).join(', '), 'anos']);
      } else {
        itens.push([t.sec, 'corresp. secundárias']);
        itens.push([fmtNum(t.score), 'score']);
      }
    }
    const roteiro = contarItens(t);
    if (roteiro.total) itens.push([roteiro.total, 'sub-assuntos']);
    return itens.map(([v, l]) => `<div class="metrica"><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join('');
  }

  function fontesHTML(t) {
    if (!t.fontes || !t.fontes.length) return '<p class="aviso">Nenhuma fonte curada para este assunto — use a busca na web.</p>';
    return '<div class="fontes-lista">' + t.fontes.map((f) => {
      const tipo = norm(f.tipo || 'Link');
      const tipoCls = ['lei', 'oficial', 'manual', 'academico', 'artigo', 'curso', 'pratica', 'referencia', 'consulta', 'orientacao'].includes(tipo) ? tipo : 'referencia';
      return `
        <a class="fonte" href="${esc(f.url)}" target="_blank" rel="noopener noreferrer">
          <span class="fonte-tipo tipo-${tipoCls}">${esc(f.tipo || 'Link')}</span>
          <span class="fonte-txt"><b>${esc(f.titulo)}</b><span>${esc(f.descricao || '')}</span></span>
          <span class="fonte-seta" aria-hidden="true">↗</span>
        </a>`;
    }).join('') + '</div>';
  }

  function htmlBlocos(t) {
    const partes = [];
    (t.blocos || []).forEach((b) => {
      const peg = /^Pegadinha/i.test(b.titulo || '');
      if (peg) {
        partes.push(`<div class="det-bloco pegadinha"><h3>⚠️ ${esc(b.titulo)}</h3>${b.html}</div>`);
      } else {
        partes.push(`<h4>${esc(b.titulo)}</h4>${b.html}`);
      }
    });
    if (t.como_cobra_html) partes.push(`<h4>Como a AOCP cobra</h4>${t.como_cobra_html}`);
    if (t.pratica_html) partes.push(`<h4>Prática recomendada</h4>${t.pratica_html}`);
    return partes.join('');
  }

  function subassuntosHTML(t) {
    const subs = t.subassuntos || [];
    if (!subs.length) return '';
    const est = estado.subassuntos[t.id] || {};
    const feitos = subs.filter((s) => est[s.id] && est[s.id].estudado).length;
    const total = subs.length;
    const pct = total ? Math.round((feitos / total) * 100) : 0;
    const cards = subs.map((s, idx) => {
      const feito = itemEstudado(t.id, s.id);
      const pontos = (s.pontos || []).filter((p) => p && String(p).trim());
      const pontosHTML = pontos.length
        ? `<ul class="item-fatos">${pontos.map((p) => `<li>${p}</li>`).join('')}</ul>`
        : '';
      const detalhes = (s.detalhes || []).filter((d) => d && d.titulo);
      const detalhesHTML = detalhes.length
        ? `<details class="item-detalhes">
            <summary>Ver conteúdo detalhado (${detalhes.length} ${detalhes.length === 1 ? 'tema' : 'temas'})</summary>
            <div class="item-detalhes-corpo">
              ${detalhes.map((d) => {
                const dp = (d.pontos || []).filter((p) => p && String(p).trim());
                return `<div class="detalhe-tema">
                  <h6>${esc(d.titulo)}</h6>
                  ${dp.length ? `<ul class="item-fatos">${dp.map((p) => `<li>${p}</li>`).join('')}</ul>` : ''}
                </div>`;
              }).join('')}
            </div>
          </details>`
        : '';
      return `<div class="item-estudo${feito ? ' feito' : ''}" data-item-id="${esc(s.id)}">
        <label class="item-check" title="${feito ? 'Desmarcar sub-assunto' : 'Marcar sub-assunto como estudado'}">
          <input type="checkbox" data-item-check="${esc(s.id)}"${feito ? ' checked' : ''} aria-label="Marcar sub-assunto “${esc(s.titulo)}” como estudado">
          <span class="item-num">${idx + 1}</span>
        </label>
        <div class="item-conteudo">
          <h5>${esc(s.titulo)}</h5>
          ${pontosHTML}
          ${detalhesHTML}
        </div>
      </div>`;
    }).join('');
    return `<div class="roteiro-secao" data-secao-roteiro="0">
      <div class="roteiro-cab">
        <h4>Assunto: ${esc(t.apelido || t.nome)}</h4>
        <span class="roteiro-prog"><b>${feitos}</b> de ${total} ${total === 1 ? 'sub-assunto estudado' : 'sub-assuntos estudados'}</span>
      </div>
      <div class="roteiro-barra" aria-hidden="true"><i style="width:${pct}%"></i></div>
      <div class="roteiro-itens">${cards}</div>
    </div>`;
  }

  function estudoObsHTML(t) {
    return (t.estudo_obs || []).map((sec) => {
      const cls = sec.tipo === 'alerta' ? ' roteiro-alerta' : '';
      return `<div class="roteiro-secao roteiro-texto${cls}">
        <h4>${esc(sec.titulo)}</h4>
        ${sec.html || ''}
      </div>`;
    }).join('');
  }

  function praticaHTML(t) {
    const r = RESUMO_PRATICA[t.id] || { aocp: 0, geral: 0 };
    const a = Number(r.aocp) || 0;
    const g = Number(r.geral) || 0;
    const base = encodeURIComponent(t.id);
    const botoes = [];
    if (a > 0) {
      botoes.push(`<a class="btn btn-primario btn-mini" href="/?assunto=${base}&fonte=aocp&iniciar=1">🎯 Praticar AOCP (${a})</a>`);
    }
    if (g > 0) {
      botoes.push(`<a class="btn ${a === 0 ? 'btn-primario ' : ''}btn-mini" href="/?assunto=${base}&fonte=geral&iniciar=1">${a > 0 ? '📚 Reforço no banco geral' : '🎯 Praticar questões'} (${g})</a>`);
    }
    if (a > 0 && g > 0) {
      botoes.push(`<a class="btn btn-mini btn-fantasma" href="/?assunto=${base}&fonte=todas&iniciar=1">Todas (${a + g})</a>`);
    }
    let nota;
    if (t.tipo === 'basico') {
      nota = 'Questões AOCP do bloco + seleção de reserva do banco geral (outras bancas). O progresso das respostas fica salvo no app de questões.';
    } else if (a === 0) {
      nota = 'Este item não tem questão AOCP no histórico — pratique pelo banco geral (outras bancas), mapeado pelos tópicos do plano.';
    } else {
      nota = 'As questões AOCP são as do histórico da banca para este item; o reforço no banco geral usa tópicos equivalentes de outras bancas.';
    }
    return `
      <div class="det-bloco pratica" id="blocoPratica">
        <h3>🎯 Praticar questões deste assunto</h3>
        <div class="pratica-acoes">${botoes.join('') || '<span class="pratica-nota">Sem questões mapeadas para este assunto.</span>'}</div>
        <p class="pratica-nota">${nota}</p>
      </div>`;
  }

  function htmlDetalhe(t) {
    const extras = [
      `<a class="btn btn-mini" target="_blank" rel="noopener noreferrer" href="https://www.google.com/search?q=${encodeURIComponent(t.busca_query)}">🔎 Buscar mais na web</a>`,
    ];
    const editalTxt = t.tipo === 'especifico'
      ? `<p class="det-edital"><b>Texto do edital (Anexo III, item ${t.numero}):</b> ${esc(t.texto_edital)}</p>`
      : `<p class="det-edital"><b>No edital:</b> ${t.q_edital} questões · ${t.pontos} pontos · peso ${Math.round((t.pontos / 100) * 100)}% da prova.</p>`;

    return `
      <div class="det-cabeca">
        <h2 id="drawerTitulo">${esc(t.nome)}</h2>
        <div class="det-metricas">${metricasDetalhe(t)}</div>
        ${editalTxt}
      </div>

      <div class="det-bloco cont">
        <h3>📋 Sub-assuntos para estudar</h3>
        ${(t.subassuntos && t.subassuntos.length) ? subassuntosHTML(t) : htmlBlocos(t)}
        ${(t.estudo_obs && t.estudo_obs.length) ? `<div class="estudo-obs">${estudoObsHTML(t)}</div>` : ''}
      </div>

      ${TEM_PRATICA ? praticaHTML(t) : ''}

      <div class="det-bloco prog" id="blocoProgresso" aria-live="polite"></div>

      <div class="det-bloco anot">
        <h3>📝 Minhas anotações</h3>
        <textarea id="anotArea" class="anot-area" maxlength="20000" spellcheck="true" placeholder="Escreva aqui suas anotações sobre este assunto: macetes, números para decorar, dúvidas, erros que cometeu nas questões…"></textarea>
        <div class="anot-rodape">
          <span class="anot-status" id="anotStatus">As anotações são salvas automaticamente neste navegador e sincronizadas na sua conta.</span>
          <span class="anot-acoes"><span id="anotContador">0/20000</span> <button class="btn btn-mini btn-fantasma" id="btnSalvarNota" type="button">Salvar agora</button></span>
        </div>
      </div>

      <div class="det-bloco fontes">
        <h3>🔗 Fontes de estudo (${t.fontes.length})</h3>
        ${fontesHTML(t)}
        <div class="fontes-extras">${extras.join('')}</div>
        <p class="aviso">Links abrem em nova aba. ${TEM_PRATICA ? 'Para treinar, use os botões “Praticar questões deste assunto” no topo deste painel.' : 'Este plano não tem banco de questões próprio neste app; use as fontes acima, a busca na web e o painel AOCP local indicado no Guia do edital.'}</p>
      </div>`;
  }

  function infoRevisaoHTML(p, status) {
    if (status !== 'estudado') return '<span>Marque como <b>Estudado</b> para ativar a revisão sugerida.</span>';
    const partes = [];
    if (p.estudado_em) partes.push(`<b>Estudado em</b> ${fmtData(p.estudado_em)}`);
    if (p.revisado_em) partes.push(`<b>Última revisão</b> ${fmtData(p.revisado_em)}`);
    if (p.proxima_revisao) {
      const d = p.dias_para_revisao;
      let sit = `em ${d} ${d === 1 ? 'dia' : 'dias'}`;
      let cls = 'ok';
      if (p.revisao_status === 'hoje') { sit = 'hoje'; cls = 'hoje'; }
      else if (p.revisao_status === 'atrasada') { sit = `atrasada há ${Math.abs(d)} ${Math.abs(d) === 1 ? 'dia' : 'dias'}`; cls = 'vencido'; }
      partes.push(`<b>Próxima revisão sugerida:</b> ${fmtDataCurta(p.proxima_revisao)} <span class="${cls}">(${sit})</span>`);
    }
    return partes.join(' · ');
  }

  function renderBlocoProgresso(tid) {
    const el = $('#blocoProgresso');
    if (!el) return;
    const p = getProg(tid);
    const status = p.status || 'nao_estudado';
    const conf = p.confianca || 0;
    const legenda = conf > 0
      ? `<b>${conf}/5</b> · ${CONF_LABEL[conf]}`
      : 'Sem avaliação — clique de 1 (não entendi) a 5 (domino)';
    el.innerHTML = `
      <h3>✅ Meu progresso neste assunto</h3>
      <div class="prog-linha">
        <span class="rot">Status</span>
        <div class="seg" role="group" aria-label="Status de estudo">
          ${STATUS_ORDEM.map((s) => `<button type="button" data-status="${s}" class="${status === s ? 'ativo' : ''}" aria-pressed="${status === s}">${STATUS_LABEL[s]}</button>`).join('')}
        </div>
      </div>
      <div class="prog-linha">
        <span class="rot">Quanto entendi</span>
        <div class="conf-botoes" role="group" aria-label="Nível de compreensão (1 a 5)">
          ${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="conf-btn ${conf === n ? 'on' : ''}" data-conf="${n}" aria-pressed="${conf === n}" title="${CONF_LABEL[n]}">${n}</button>`).join('')}
        </div>
        <span class="conf-legenda">${legenda}</span>
      </div>
      <div class="revisao-linha">
        <span class="info">${infoRevisaoHTML(p, status)}</span>
        ${status === 'estudado' ? '<button class="btn btn-mini" id="btnRevisao" type="button">🔁 Registrar revisão de hoje</button>' : ''}
      </div>`;
  }

  function atualizarRodapeDrawer() {
    const rod = $('#drawerRodape');
    if (!drawerAberto) { rod.innerHTML = ''; return; }
    const { ids } = drawerNav;
    const idx = ids.indexOf(drawerAberto);
    const prev = idx > 0 ? POR_ID[ids[idx - 1]] : null;
    const next = idx >= 0 && idx < ids.length - 1 ? POR_ID[ids[idx + 1]] : null;
    rod.innerHTML = `
      <button class="btn btn-mini" type="button" data-nav="${prev ? prev.id : ''}" ${prev ? '' : 'disabled'} title="${prev ? 'Anterior: ' + esc(prev.nome) : ''}">← <span>${prev ? esc(prev.apelido) : 'Anterior'}</span></button>
      <button class="btn btn-mini" type="button" data-nav="${next ? next.id : ''}" ${next ? '' : 'disabled'} title="${next ? 'Próximo: ' + esc(next.nome) : ''}"><span>${next ? esc(next.apelido) : 'Próximo'}</span> →</button>`;
  }

  function autoGrow(ta) {
    ta.style.height = 'auto';
    ta.style.height = Math.min(Math.max(ta.scrollHeight, 130), 460) + 'px';
  }

  function setAnotStatus(tipo, iso) {
    const el = $('#anotStatus');
    if (!el) return;
    el.classList.remove('salvo', 'salvando', 'erro');
    if (tipo === 'salvo') {
      el.classList.add('salvo');
      el.textContent = iso ? `✓ Salvo às ${fmtHora(iso)}` : '✓ Anotação salva';
    } else if (tipo === 'salvando' || tipo === 'digitando') {
      el.classList.add('salvando');
      el.textContent = tipo === 'salvando' ? 'Salvando…' : 'Digitando…';
    } else if (tipo === 'erro') {
      el.classList.add('erro');
      el.textContent = '⚠ Não foi possível salvar. Tentaremos novamente.';
    } else {
      const a = drawerAberto && estado.anotacoes[drawerAberto];
      el.textContent = a ? `Salvo às ${fmtHora(a.atualizado_em)}` : 'As anotações são salvas automaticamente neste navegador e sincronizadas na sua conta.';
    }
  }
  function setContador(len) {
    const el = $('#anotContador');
    if (el) el.textContent = `${len}/20000`;
  }

  function abrirTopico(tid) {
    const t = POR_ID[tid];
    if (!t) return;
    flushNota();
    drawerAberto = tid;
    corDrawer(t);

    // navegação anterior/próximo conforme o contexto
    if (abaAtiva === 'assuntos') {
      drawerNav.ids = listaRenderizada.map((x) => x.id);
    } else {
      drawerNav.ids = TOPICOS.slice().sort((a, b) => a.prioridade - b.prioridade).map((x) => x.id);
    }
    if (!drawerNav.ids.includes(tid)) drawerNav.ids = TOPICOS.map((x) => x.id);

    $('#drawerTags').innerHTML = `
      <span class="id-assunto">${esc(t.id)}</span>
      <span class="badge badge-faixa">${esc(FAIXA_BADGE[t.faixa] || '')}</span>
      <span class="badge badge-grupo">${esc(t.grupo)}</span>
      <span class="badge badge-status st-${getProg(tid).status}">${STATUS_LABEL[getProg(tid).status || 'nao_estudado']}</span>`;

    $('#drawerCorpo').innerHTML = htmlDetalhe(t);
    renderBlocoProgresso(tid);

    const ta = $('#anotArea');
    ta.value = getNota(tid);
    setContador(ta.value.length);
    setAnotStatus('idle');
    autoGrow(ta);
    ta.addEventListener('input', () => {
      autoGrow(ta);
      setContador(ta.value.length);
      agendarSalvarNota();
    });
    ta.addEventListener('blur', () => { flushNota(); });
    $('#btnSalvarNota').addEventListener('click', () => { flushNota(true); });

    const drawer = $('#drawer');
    const overlay = $('#drawerOverlay');
    overlay.hidden = false;
    requestAnimationFrame(() => {
      drawer.classList.add('aberto');
      drawer.setAttribute('aria-hidden', 'false');
      overlay.classList.add('visivel');
    });
    document.body.style.overflow = 'hidden';
    $('#drawerCorpo').scrollTop = 0;
    atualizarRodapeDrawer();
    try { history.replaceState(null, '', '#assunto/' + tid); } catch (e) { /* file:// */ }
    setTimeout(() => { const f = $('#drawerFechar'); if (f) f.focus({ preventScroll: true }); }, 60);
  }

  function fecharDrawer() {
    if (!drawerAberto) return;
    flushNota();
    const drawer = $('#drawer');
    const overlay = $('#drawerOverlay');
    drawer.classList.remove('aberto');
    drawer.setAttribute('aria-hidden', 'true');
    overlay.classList.remove('visivel');
    document.body.style.overflow = '';
    drawerAberto = null;
    try { history.replaceState(null, '', '#' + abaAtiva); } catch (e) { /* file:// */ }
    setTimeout(() => { if (!drawerAberto) { overlay.hidden = true; } }, 240);
  }

  // ------------------------------------------------------------------ anotações (autosave)
  let notaTimer = null;
  let notaPendente = null; // {tid, texto}
  let notaSalvando = false;

  function agendarSalvarNota() {
    const ta = $('#anotArea');
    if (!ta || !drawerAberto) return;
    notaPendente = { tid: drawerAberto, texto: ta.value };
    setAnotStatus('digitando');
    clearTimeout(notaTimer);
    notaTimer = setTimeout(() => { salvarNota(); }, 700);
  }

  function flushNota(forcar) {
    clearTimeout(notaTimer);
    if (notaPendente || forcar) {
      if (forcar && drawerAberto) {
        const ta = $('#anotArea');
        if (ta) {
          const texto = ta.value;
          const atual = getNota(drawerAberto);
          if (texto !== atual) notaPendente = { tid: drawerAberto, texto };
        }
      }
      if (notaPendente) salvarNota();
    }
  }

  async function salvarNota() {
    clearTimeout(notaTimer);
    if (!notaPendente || notaSalvando) return;
    const { tid, texto } = notaPendente;
    notaPendente = null;
    notaSalvando = true;
    if (drawerAberto === tid) setAnotStatus('salvando');
    try {
      const agora = new Date().toISOString();
      let anotacao = null;
      if (!texto.trim()) {
        delete estado.anotacoes[tid];
      } else {
        const anterior = estado.anotacoes[tid];
        anotacao = { texto, criado_em: (anterior && anterior.criado_em) || agora, atualizado_em: agora };
        estado.anotacoes[tid] = anotacao;
      }
      salvarEstadoLocal();
      agendarSync();
      if (drawerAberto === tid) {
        setAnotStatus('salvo', anotacao ? anotacao.atualizado_em : null);
        if (!anotacao) setAnotStatus('idle');
      }
      renderResumo();
      renderFaixas();
      renderLista();
      if (abaAtiva === 'cronograma') renderCronograma();
    } catch (e) {
      if (!notaPendente || notaPendente.tid !== tid) notaPendente = { tid, texto };
      if (drawerAberto === tid) setAnotStatus('erro');
      toast('Não foi possível salvar a anotação: ' + e.message, true);
    } finally {
      notaSalvando = false;
      if (notaPendente) {
        clearTimeout(notaTimer);
        notaTimer = setTimeout(() => { salvarNota(); }, 500);
      }
    }
  }

  // ------------------------------------------------------------------ cronograma
  function chipTopico(tid) {
    const t = POR_ID[tid];
    if (!t) return '';
    const p = getProg(tid);
    const cls = [(p.status || 'nao_estudado') === 'estudado' ? 'estudado' : '', (p.status || 'nao_estudado') === 'estudando' ? 'estudando' : '', t.faixa === 'basica' ? 'basica' : ''].join(' ');
    const label = t.faixa === 'basica' ? t.id : `${t.id} · ${t.apelido}`;
    return `<button class="top-chip ${cls}" type="button" data-topico="${t.id}" title="${esc(t.nome)}"><span class="dot"></span>${esc(label)}</button>`;
  }

  function renderCronograma() {
    const hoje = estado.hoje;
    const s = calcularStats();
    const dentro = SEMANAS.find((w) => w.inicio <= hoje && hoje <= w.fim);
    const antes = hoje < SEMANAS[0].inicio;
    const depois = hoje > SEMANAS[SEMANAS.length - 1].fim;
    let caixa;
    if (dentro) caixa = `<span>Semana atual</span><b>Semana ${dentro.semana} · ${dentro.datas}</b><small>Hoje: ${fmtData(hoje)}</small>`;
    else if (antes) caixa = `<span>O plano começa em breve</span><b>Semana 1 · ${SEMANAS[0].datas}</b><small>Hoje: ${fmtData(hoje)}</small>`;
    else if (depois) caixa = `<span>Plano concluído</span><b>Prova: ${esc(META.prova_label || '04/04/2027')}</b><small>Hoje: ${fmtData(hoje)}</small>`;
    else caixa = `<span>Cronograma</span><b>14 semanas</b><small>Hoje: ${fmtData(hoje)}</small>`;

    const descricaoCronograma = PLANO.cronograma.descricao || 'De 29/12/2026 a 04/04/2027 · ~12h/semana, com 67% do tempo em Conhecimentos Específicos · 6 simulados completos inéditos. Cada semana indica os assuntos do plano; clique neles para estudar, marcar progresso e anotar.';
    $('#cronogramaTopo').innerHTML = `
      <div class="crono-hero">
        <div>
          <h2>Cronograma de 14 semanas</h2>
          <p>${esc(descricaoCronograma)}</p>
        </div>
        <div class="atual-box">${caixa}<small style="margin-top:6px">${s.estudados} de ${s.total} assuntos estudados no plano</small></div>
      </div>`;

    const rot = PLANO.cronograma.rotina;
    const rotHeaders = rot.headers || ['Período', 'Segunda a sexta', 'Sábado', 'Domingo', 'Total'];
    $('#rotinaSemanal').innerHTML = `
      <h3>Rotina semanal padrão (≈ 12h/semana)</h3>
      <div style="overflow-x:auto"><table>
        <thead><tr>${rotHeaders.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
        <tbody>${rot.linhas.map((l) => `<tr><td><b>${esc(l.periodo)}</b></td>${l.cells.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody>
      </table></div>
      ${rot.notas_html.map((h) => `<p class="nota">${h}</p>`).join('')}`;

    $('#marcosEdital').innerHTML = `
      <h3>Marcos do edital</h3>
      <ul class="marcos-lista">${PLANO.cronograma.marcos_edital.map((m) => `<li><span class="m-data">${esc(m.data)}</span><span class="m-txt">${esc(m.marco)}</span></li>`).join('')}</ul>`;

    $('#listaSemanas').innerHTML = SEMANAS.map((w) => {
      const ids = w.topicos;
      const est = ids.filter((id) => getProg(id).status === 'estudado').length;
      const isAtual = !!dentro && dentro.semana === w.semana;
      const passada = w.fim < hoje;
      let chips = '';
      const limite = 9;
      const mostrados = ids.slice(0, limite);
      chips += mostrados.map(chipTopico).join('');
      if (ids.length > limite) chips += `<span class="top-chip" title="Mais assuntos nesta semana">+${ids.length - limite} assuntos em revisão</span>`;
      chips += (w.basicas || []).map(chipTopico).join('');
      const marcosExtras = (w.marcos || []).filter((m) => !/^Simulado/i.test(m));
      return `
        <article class="semana ${isAtual ? 'atual' : ''} ${passada ? 'passada' : ''} ${w.tem_simulado ? 'simulado' : ''}">
          <div class="sem-cab">
            <span class="sem-num">Semana ${w.semana}</span>
            <span class="sem-datas">${esc(w.datas)}</span>
            ${isAtual ? '<span class="sem-tag atual">Semana atual</span>' : ''}
            ${w.tem_simulado ? '<span class="sem-tag sim">Simulado</span>' : ''}
            <span class="sem-prog" title="Assuntos específicos estudados nesta semana">${est}/${ids.length} estudados</span>
          </div>
          <div class="sem-linha esp"><span class="rot">ESP</span>${w.esp_html}</div>
          <div class="sem-linha"><span class="rot">Básicas</span>${w.basicas_html}</div>
          <div class="sem-linha"><span class="rot">Prática</span>${w.pratica_html}</div>
          ${marcosExtras.length ? `<div class="sem-chips">${marcosExtras.map((m) => `<span class="sem-tag marco">📌 ${esc(m)}</span>`).join('')}</div>` : ''}
          <div class="sem-chips" aria-label="Assuntos da semana">${chips}</div>
        </article>`;
    }).join('');
  }

  // ------------------------------------------------------------------ guia do edital
  function renderGuia() {
    const g = GUIA;
    const tot = g.estrutura_total;
    const html = [];
    const resumoHero = g.resumo_hero || `Resumo do Edital nº 545/2026 (cargo ${META.codigo || ''} — ${META.cargo || ''}), regras de aprovação, metas, estrutura da prova e links úteis. Use como consulta rápida enquanto estuda.`;
    const obsFases = g.observacao_fases || '';
    const provaLabel = META.prova_label || '04/04/2027';
    const localProva = META.local_prova || 'Curitiba/PR';
    html.push(`
      <div class="crono-hero" style="margin-bottom:16px">
        <div>
          <h2>Guia do edital</h2>
          <p>${esc(resumoHero)}</p>
        </div>
        <div class="atual-box"><span>Prova objetiva</span><b>${esc(provaLabel)}</b><small>${tot.questoes} questões · ${tot.pontos} pontos · ${esc(localProva)}</small></div>
      </div>`);

    html.push('<div class="guia-grid">');

    html.push(`<div class="guia-card"><h3><span class="g-ic">📌</span> Ficha do certame</h3>
      <table><tbody>${g.ficha.map((f) => `<tr><td style="width:34%;color:var(--muted);font-weight:600">${esc(f.item)}</td><td>${esc(f.valor)}</td></tr>`).join('')}</tbody></table></div>`);

    html.push(`<div class="guia-card"><h3><span class="g-ic">📝</span> Estrutura da prova objetiva</h3>
      <table><thead><tr><th>Disciplina</th><th class="num">Questões</th><th class="num">Pontos</th><th>Peso</th></tr></thead><tbody>
        ${g.estrutura.map((b) => `<tr><td><b>${esc(b.disciplina)}</b></td><td class="num">${b.questoes}</td><td class="num">${b.pontos}</td><td><span class="barra-mini"><i style="width:${b.pontos}%"></i></span>${b.pontos}%</td></tr>`).join('')}
        <tr><td><b>Total</b></td><td class="num"><b>${tot.questoes}</b></td><td class="num"><b>${tot.pontos}</b></td><td>—</td></tr>
      </tbody></table>
      <p class="aviso">Cada questão vale ${tot.pontos_por_questao} pontos e tem 5 alternativas (A–E), com apenas 1 correta. <b>Aprovação:</b> ≥ ${g.aprovacao.pontuacao_minima_objetiva} pontos e pontuação diferente de zero em todas as disciplinas. ${esc(obsFases)}</p></div>`);

    html.push(`<div class="guia-card"><h3><span class="g-ic">⚖️</span> Regras que mudam a estratégia</h3>
      <ul class="regras">${g.regras_html.map((r) => `<li>${r}</li>`).join('')}</ul>
      <p class="aviso"><b>Desempate (item 15.3):</b> 1º) maior idade entre candidatos com 60 anos ou mais; 2º) maior nota em Conhecimentos Específicos; 3º) sorteio público.</p></div>`);

    html.push(`<div class="guia-card"><h3><span class="g-ic">🧑‍⚕️</span> ${esc(META.atribuicoes_titulo || 'Atribuições do cargo (Anexo II)')}</h3>
      <div class="quote">“${esc(g.atribuicoes)}”</div>
      <p class="aviso">Cada trecho dessas atribuições conversa com itens do Anexo III — é o melhor “sumário” do que a banca pode cobrar.</p></div>`);

    html.push(`<div class="guia-card largo"><h3><span class="g-ic">🎯</span> Metas por disciplina (nos simulados)</h3>
      <div style="overflow-x:auto"><table><thead><tr><th>Disciplina</th><th class="num">Questões</th><th>Meta mínima (aprovado)</th><th>Meta segura (classificação)</th><th>Meta de excelência</th></tr></thead><tbody>
        ${g.metas.map((m) => `<tr><td><b>${esc(m.disciplina)}</b></td><td class="num">${esc(m.questoes)}</td><td>${esc(m.minima)}</td><td><b>${esc(m.segura)}</b></td><td>${esc(m.excelencia)}</td></tr>`).join('')}
      </tbody></table></div>
      <p class="aviso">${esc(g.nota_metas || 'A meta “segura” é o alvo do plano.')}</p></div>`);

    html.push(`<div class="guia-card"><h3><span class="g-ic">🧪</span> Simulados completos</h3>
      <table><thead><tr><th>Sem.</th><th>Simulado</th><th>Meta</th><th>Depois</th></tr></thead><tbody>
        ${g.simulados.map((s) => `<tr><td class="num">${esc(s.semana)}</td><td><b>${esc(s.simulado)}</b></td><td>${esc(s.meta)}</td><td>${esc(s.depois)}</td></tr>`).join('')}
      </tbody></table></div>`);

    html.push(`<div class="guia-card"><h3><span class="g-ic">📊</span> Incidência por grupo do Anexo III</h3>
      <table><thead><tr><th>Grupo</th><th class="num">Q</th><th class="num">% esp.</th><th class="num">Itens com questão</th></tr></thead><tbody>
        ${g.grupos.map((x) => `<tr><td>${esc(x.grupo)}</td><td class="num">${x.n}</td><td class="num">${fmtPct(x.pct_especificas)}%</td><td class="num">${x.itens_com_questoes}/${x.itens}</td></tr>`).join('')}
      </tbody></table>
      <p class="aviso">${esc(g.nota_grupos || '')}</p></div>`);

    const praticaTxt = TEM_PRATICA
      ? ' e o botão <b>Praticar questões</b> para treinar as questões AOCP e o reforço no banco geral'
      : '';
    const comoUsar = `(1) filtre por <b>Tier A</b> e estude um assunto por vez; (2) marque cada <b>sub-assunto</b> conforme estuda — ao concluir todos, o assunto vira <b>Estudado</b> automaticamente; avalie de 1 a 5 o quanto entendeu; (3) escreva suas anotações — elas são salvas automaticamente; (4) use as <b>fontes de estudo</b> de cada assunto (links oficiais, leis, manuais e artigos)${praticaTxt}; (5) acompanhe as revisões sugeridas e o <b>Cronograma</b> de 14 semanas; (6) exporte um backup em JSON quando quiser.`;
    html.push(`<div class="guia-card larga"><h3><span class="g-ic">🔗</span> Links úteis e como usar o app</h3>
      <div class="guia-links">${g.links.map((l) => `<a class="guia-link" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.titulo)} <span>↗</span></a>`).join('')}</div>
      <p class="aviso" style="margin-top:12px"><b>Como usar:</b> ${comoUsar}</p>
      <p class="aviso"><b>Dados:</b> ${g.nota_dados_app || g.nota_dados || ''}</p></div>`);

    html.push('</div>');
    $('#guiaConteudo').innerHTML = html.join('');
  }

  // ------------------------------------------------------------------ abas
  function mudarAba(nome, pushHash) {
    if (!['assuntos', 'cronograma', 'guia'].includes(nome)) nome = 'assuntos';
    abaAtiva = nome;
    $$('.aba').forEach((b) => b.classList.toggle('ativa', b.dataset.aba === nome));
    $$('.painel-aba').forEach((sec) => sec.classList.toggle('ativa', sec.id === 'aba-' + nome));
    if (nome === 'cronograma') renderCronograma();
    if (nome === 'guia') renderGuia();
    if (pushHash !== false) {
      try { history.replaceState(null, '', '#' + nome); } catch (e) { /* file:// */ }
    }
    window.scrollTo(0, 0);
  }

  // ------------------------------------------------------------------ eventos
  function ligarEventos() {
    // abas
    $$('.aba').forEach((b) => b.addEventListener('click', () => mudarAba(b.dataset.aba)));

    // filtros
    const fBusca = $('#fBusca');
    let buscaTimer = null;
    fBusca.addEventListener('input', () => {
      filtros.busca = fBusca.value;
      $('#fBuscaLimpar').hidden = !fBusca.value;
      clearTimeout(buscaTimer);
      buscaTimer = setTimeout(() => { renderLista(); sincronizarControles(); }, 120);
    });
    $('#fBuscaLimpar').addEventListener('click', () => {
      fBusca.value = ''; filtros.busca = ''; $('#fBuscaLimpar').hidden = true; renderLista(); sincronizarControles(); fBusca.focus();
    });
    $('#fFaixa').addEventListener('change', (e) => { filtros.faixa = e.target.value; renderAssuntos(); });
    $('#fGrupo').addEventListener('change', (e) => { filtros.grupo = e.target.value; renderAssuntos(); });
    $('#fStatus').addEventListener('change', (e) => { filtros.status = e.target.value; renderAssuntos(); });
    $('#fConfianca').addEventListener('change', (e) => { filtros.confianca = e.target.value; renderAssuntos(); });
    $('#fOrdem').addEventListener('change', (e) => { filtros.ordem = e.target.value; renderAssuntos(); });
    $('#fAnotacao').addEventListener('change', (e) => { filtros.anotacao = e.target.checked; renderAssuntos(); });

    function limparFiltros() {
      filtros.busca = ''; filtros.faixa = 'todas'; filtros.grupo = 'todos'; filtros.status = 'todos';
      filtros.confianca = 'todas'; filtros.anotacao = false; filtros.ordem = 'prioridade';
      renderAssuntos();
    }
    $('#bLimpar').addEventListener('click', limparFiltros);
    $('#bLimparVazio').addEventListener('click', limparFiltros);

    // chips de atalho
    $('#chipsRapidos').addEventListener('click', (e) => {
      const b = e.target.closest('.chip-f');
      if (!b) return;
      const a = b.dataset.atalho;
      if (a === 'tierA') { filtros.faixa = filtros.faixa === 'A' ? 'todas' : 'A'; }
      else if (a === 'naoEstudados') {
        const ativo = filtros.status === 'nao_estudado' && filtros.faixa === 'todas';
        filtros.status = ativo ? 'todos' : 'nao_estudado';
        if (!ativo) filtros.faixa = 'todas';
      } else if (a === 'revisar') { filtros.status = filtros.status === 'revisao' ? 'todos' : 'revisao'; }
      else if (a === 'gaps') { filtros.faixa = filtros.faixa === 'gap' ? 'todas' : 'gap'; }
      else if (a === 'basicas') { filtros.faixa = filtros.faixa === 'basica' ? 'todas' : 'basica'; }
      else if (a === 'comAnotacao') { filtros.anotacao = !filtros.anotacao; }
      renderAssuntos();
    });

    // faixas de resumo
    $('#faixasResumo').addEventListener('click', (e) => {
      const b = e.target.closest('.faixa-mini');
      if (!b) return;
      const f = b.dataset.faixa;
      filtros.faixa = filtros.faixa === f ? 'todas' : f;
      renderAssuntos();
    });

    // ações do resumo
    $('#resumoTopo').addEventListener('click', (e) => {
      const b = e.target.closest('[data-acao-topo]');
      if (!b) return;
      const acao = b.dataset.acaoTopo;
      if (acao === 'abrir') abrirTopico(b.dataset.id);
      else if (acao === 'aba') mudarAba(b.dataset.aba);
      else if (acao === 'filtrar-revisao') {
        filtros.status = filtros.status === 'revisao' ? 'todos' : 'revisao';
        mudarAba('assuntos'); renderAssuntos();
      } else if (acao === 'filtrar-anotacao') {
        filtros.anotacao = !filtros.anotacao;
        mudarAba('assuntos'); renderAssuntos();
      }
    });

    // lista de assuntos (delegação)
    const lista = $('#listaAssuntos');
    lista.addEventListener('click', (e) => {
      const card = e.target.closest('.card-assunto');
      if (!card) return;
      const tid = card.dataset.id;
      const btn = e.target.closest('[data-acao]');
      if (btn) {
        e.stopPropagation();
        if (btn.dataset.acao === 'estudar') toggleEstudadoRapido(tid);
        else abrirTopico(tid);
      } else {
        abrirTopico(tid);
      }
    });
    lista.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const card = e.target.closest('.card-assunto');
      if (!card || e.target !== card) return;
      e.preventDefault();
      abrirTopico(card.dataset.id);
    });

    // cronograma: clique em chips de assunto
    $('#aba-cronograma').addEventListener('click', (e) => {
      const chip = e.target.closest('[data-topico]');
      if (chip) abrirTopico(chip.dataset.topico);
    });

    // drawer: fechar / overlay
    $('#drawerFechar').addEventListener('click', fecharDrawer);
    $('#drawerOverlay').addEventListener('click', fecharDrawer);

    // drawer: progresso (delegação dentro do bloco)
    $('#drawerCorpo').addEventListener('click', (e) => {
      if (!drawerAberto) return;
      const tid = drawerAberto;
      const bStatus = e.target.closest('[data-status]');
      if (bStatus) {
        const novo = bStatus.dataset.status;
        const p = getProg(tid);
        if ((p.status || 'nao_estudado') === novo) return;
        const patch = { status: novo };
        if (novo === 'nao_estudado') patch.confianca = 0;
        setProgresso(tid, patch);
        return;
      }
      const bConf = e.target.closest('[data-conf]');
      if (bConf) {
        const n = parseInt(bConf.dataset.conf, 10);
        const atual = getProg(tid).confianca || 0;
        setProgresso(tid, { confianca: atual === n ? 0 : n });
        return;
      }
      if (e.target.closest('#btnRevisao')) {
        registrarRevisao(tid);
        return;
      }
      if (e.target.closest('#btnSalvarNota')) {
        flushNota(true);
        return;
      }
      const itemCard = e.target.closest('.item-estudo');
      if (itemCard && (e.target.closest('h5') || e.target === itemCard)) {
        const chk = itemCard.querySelector('input[data-item-check]');
        if (chk) {
          e.preventDefault();
          const novo = !itemEstudado(tid, chk.dataset.itemCheck);
          marcarItemEstudado(tid, chk.dataset.itemCheck, novo);
        }
      }
    });

    // drawer: checklist do roteiro (itens de estudo)
    $('#drawerCorpo').addEventListener('change', (e) => {
      const chk = e.target.closest('input[data-item-check]');
      if (chk && drawerAberto) marcarItemEstudado(drawerAberto, chk.dataset.itemCheck, chk.checked);
    });

    // drawer: navegação anterior/próximo
    $('#drawerRodape').addEventListener('click', (e) => {
      const b = e.target.closest('[data-nav]');
      if (!b) return;
      const id = b.dataset.nav;
      if (id) abrirTopico(id);
    });

    // atalhos de teclado
    document.addEventListener('keydown', (e) => {
      const alvo = e.target;
      const digitando = alvo && (alvo.tagName === 'INPUT' || alvo.tagName === 'TEXTAREA' || alvo.tagName === 'SELECT' || alvo.isContentEditable);
      if (e.key === 'Escape') {
        if (drawerAberto) { e.preventDefault(); fecharDrawer(); }
        return;
      }
      if (e.key === '/' && !digitando) {
        e.preventDefault();
        if (abaAtiva !== 'assuntos') mudarAba('assuntos');
        const inp = $('#fBusca'); if (inp) { inp.focus(); inp.select(); }
      }
    });

    // exportar backup / status da conta
    const btnExportar = $('#btnExportar');
    if (btnExportar) btnExportar.addEventListener('click', exportarBackup);
    const btnExportarRodape = $('#btnExportarRodape');
    if (btnExportarRodape) btnExportarRodape.addEventListener('click', exportarBackup);
    const syncStatus = $('#syncStatus');
    if (syncStatus) {
      syncStatus.addEventListener('click', () => {
        if (!usuarioAtual) window.location.href = '/entrar?voltar=' + encodeURIComponent(ROTA_PLANO);
      });
    }
    window.addEventListener('online', () => {
      if (alteracaoPendente && usuarioAtual) enviarEstadoServidor();
    });

    // salvar pendências antes de fechar a aba
    window.addEventListener('beforeunload', () => {
      if (notaPendente) {
        clearTimeout(notaTimer);
        const { tid, texto } = notaPendente;
        notaPendente = null;
        const agora = new Date().toISOString();
        if (!texto.trim()) delete estado.anotacoes[tid];
        else {
          const anterior = estado.anotacoes[tid];
          estado.anotacoes[tid] = { texto, criado_em: (anterior && anterior.criado_em) || agora, atualizado_em: agora };
        }
        salvarEstadoLocal();
        agendarSync();
      }
      if (alteracaoPendente && usuarioAtual && window.AQAuth && window.AQAuth.autenticado()) {
        try {
          fetch(`${API_PLANO}/estado`, {
            method: 'PUT', keepalive: true,
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${window.AQAuth.token()}` },
            body: JSON.stringify(estadoParaSalvar()),
          });
        } catch (err) { /* ignora */ }
      }
    });

    // sombra da barra de filtros ao rolar
    window.addEventListener('scroll', () => {
      const barra = $('#barraFiltros');
      if (!barra) return;
      barra.classList.toggle('grudada', abaAtiva === 'assuntos' && window.scrollY > 150 && window.innerWidth > 720);
    }, { passive: true });
  }

  // ------------------------------------------------------------------ init
  function init() {
    // grupos no filtro (na ordem do plano)
    const grupos = [];
    TOPICOS.forEach((t) => { if (!grupos.includes(t.grupo)) grupos.push(t.grupo); });
    const selGrupo = $('#fGrupo');
    grupos.forEach((gr) => {
      const o = document.createElement('option');
      o.value = gr; o.textContent = gr;
      selGrupo.appendChild(o);
    });

    ligarEventos();
    renderAssuntos();

    // aba (ou assunto) inicial pelo hash: #cronograma, #guia, #assunto/asb-09
    const hash = (location.hash || '').replace('#', '');
    if (hash.startsWith('assunto/')) {
      const tid = decodeURIComponent(hash.slice('assunto/'.length));
      mudarAba('assuntos', false);
      if (POR_ID[tid]) {
        const t = POR_ID[tid];
        const idx = listaRenderizada.findIndex((x) => x.id === tid);
        if (idx < 0) {
          Object.assign(filtros, { busca: '', faixa: 'todas', grupo: 'todos', status: 'todos', confianca: 'todas', anotacao: false, ordem: 'prioridade' });
          renderAssuntos();
        }
        abrirTopico(tid);
      }
    } else if (['cronograma', 'guia'].includes(hash)) mudarAba(hash, false);
    else mudarAba('assuntos', false);

    window.addEventListener('hashchange', () => {
      const h = (location.hash || '').replace('#', '');
      if (h.startsWith('assunto/')) {
        const tid = decodeURIComponent(h.slice('assunto/'.length));
        if (POR_ID[tid] && drawerAberto !== tid) { if (abaAtiva !== 'assuntos') mudarAba('assuntos', false); abrirTopico(tid); }
      } else if (['assuntos', 'cronograma', 'guia'].includes(h)) {
        if (drawerAberto && h !== 'assunto/' + drawerAberto) fecharDrawer();
        if (abaAtiva !== h) mudarAba(h, false);
      }
    });

    iniciarContaPlano();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
