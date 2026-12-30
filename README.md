# App Questões + Planos de Estudos — ASB (101) e Farmacêutico Bioquímico (412)

[![Deploy no Fly.io](https://github.com/swmschmidt/app-questoes-concurso/actions/workflows/deploy.yml/badge.svg)](https://github.com/swmschmidt/app-questoes-concurso/actions/workflows/deploy.yml)

Aplicativo web para praticar questões de concursos públicos de **Auxiliar de Saúde Bucal**
e estudar com **planos de estudos integrados** (Edital nº 545/2026 · São José dos Pinhais/PR · Instituto AOCP):

- **ASB 101 — Auxiliar de Saúde Bucal:** prática de questões em `/` + plano em `/plano` (30 assuntos);
- **Farmacêutico Bioquímico 412:** plano em `/farmaceutico` (39 assuntos), em rota separada, com progresso e sincronização próprios (o banco de questões deste app continua sendo o de ASB).

**No ar:** https://app-questoes-concurso.fly.dev
**Repositório:** https://github.com/swmschmidt/app-questoes-concurso

---

## Índice

- [Funcionalidades](#funcionalidades)
- [Arquitetura](#arquitetura)
- [Como rodar localmente](#como-rodar-localmente)
- [Variáveis de ambiente e segredos](#variáveis-de-ambiente-e-segredos)
- [Banco de dados](#banco-de-dados)
- [Atualizando o banco de questões e o plano](#atualizando-o-banco-de-questões-e-o-plano)
- [Autenticação e sessão](#autenticação-e-sessão)
- [API](#api)
- [Deploy e custo no Fly.io](#deploy-e-custo-no-flyio)
- [Testes](#testes)
- [Estrutura de arquivos](#estrutura-de-arquivos)

---

## Funcionalidades

### Plano de Estudos (`/plano`)

- **30 assuntos**: 26 itens de Conhecimentos Específicos do Anexo III + 4 disciplinas básicas (LP, Matemática/Raciocínio Lógico, Informática, Legislação), com conteúdo, como a AOCP cobra, pegadinhas, textos do edital, cronograma de 14 semanas e guia do certame.
- **Fontes de estudo curadas** por assunto (125 links oficiais, leis, manuais e artigos) + busca na web.
- **Assunto → sub-assuntos do edital → conteúdo detalhado**: cada assunto abre com a lista de **sub-assuntos para estudar** (162 no total), com checkbox. Quando o conteúdo do edital enumera itens, os sub-assuntos são exatamente esses itens — ex.: `asb-09` tem 4 sub-assuntos (Controle de infecções e prevenção da infecção cruzada; Desinfecção e esterilização de materiais e instrumentais por métodos físicos e químicos; Testes químicos e biológicos para autoclaves; Utilização de EPIs), e as básicas seguem a lista numerada do edital (`LP` 17, `MAT` 9, `INFO` 10, `LEG` 2 leis). Quando o edital traz apenas um conceito genérico (“Noções de periodontia”, “Técnicas auxiliares de odontologia” etc.), os sub-assuntos são os temas do plano para aquele assunto. O conteúdo detalhado de cada sub-assunto fica em “Ver conteúdo detalhado (N temas)”, com os pontos-chave em tópicos. O progresso aparece como “3 de 4 sub-assuntos estudados”, e cada card de assunto mostra `📋 X/Y sub-assuntos`. Ao marcar todos os sub-assuntos, o assunto é marcado automaticamente como **Estudado**; ao desmarcar um sub-assunto de um assunto estudado, volta para **Estudando**.
- **Progresso por assunto**: status (não estudado / estudando / estudado), confiança de 0 a 5, revisão sugerida (1, 3, 7, 15 e 30 dias conforme a confiança), anotações livres e filtros/ordenação.
- **Praticar questões deste assunto**: cada assunto abre o app de questões já filtrado no recorte daquele item:
  - **AOCP** — questões reais da banca no histórico de ASB (2009–2016);
  - **Banco geral** — reforço com questões de outras bancas mapeadas para os tópicos/subtópicos do assunto (ou a seleção de reserva, nas básicas);
  - **Todas** — une os dois conjuntos.
  - Ex.: `/?assunto=asb-09&fonte=aocp&iniciar=1`, `/?assunto=asb-09&fonte=geral&iniciar=1`, `/?assunto=asb-09&fonte=todas&iniciar=1`.
- **Persistência**: o progresso, os sub-assuntos marcados e as anotações do plano ficam no navegador (`localStorage`) e, quando o usuário entra na conta, são sincronizados com o servidor (importando o que já existia localmente e mesclando pelo mais recente). Sem login, tudo funciona no modo visitante.
- **Exportar backup** em JSON direto pelo navegador.

### Plano de Estudos — Farmacêutico Bioquímico 412 (`/farmaceutico`)

- **39 assuntos**: 35 itens de Conhecimentos Específicos do Anexo III (Tier A 11 · Tier B 7 · Tier C 17 — todos com questão no corpus AOCP) + 4 disciplinas básicas (LP 7, MAT 5, INFO 3, LEG 5 questões), com conteúdo, como a AOCP cobra, textos do edital, **fontes de estudo curadas** (220 fontes / 115 URLs únicas), cronograma de 14 semanas, guia do certame (incluindo a prova discursiva de 20 pontos e a prova de títulos de 10 pontos) e **sub-assuntos marcáveis** (gerados a partir dos tópicos de cada item).
- **Mesma experiência do plano de ASB**: filtros/ordenação, drawer com sub-assuntos e conteúdo, status/confiança, revisão sugerida, anotações com salvamento automático e exportação de backup em JSON (`plano_farmaceutico_backup_YYYYMMDD.json`).
- **Persistência separada**: `localStorage` na chave `aq-far:plano:v1` e, com login, sincronização em `/farmaceutico/api/plano/estado` (tabela `plano_estado_farmaceutico`) — não se mistura com o progresso do ASB (`aq-asb:plano:v1` / `plano_estado`).
- **Sem prática de questões neste app**: o banco de questões do app é o de ASB; no Farmacêutico o painel do assunto não exibe os botões “Praticar questões” (use as fontes de estudo, a busca na web e o painel AOCP Farmacêutico local indicado no plano/guia). O atalho `↔ Auxiliar de Saúde Bucal (101)` troca para `/plano`, e `/plano` tem o atalho `↔ Farmacêutico Bioquímico (412)`.
- **Alias**: `/plano-farmaceutico` redireciona para `/farmaceutico`.

### Praticar (`/`)

- Banco com **16.253 questões** no total (**15.931 válidas** no payload): 15.970 questões de outras bancas + **283 questões AOCP de ASB** (2009–2016).
- Payload carregado no navegador de uma vez (~13,7 MB, ~3,1 MB gzip, cacheado pelo browser).
- **Modo assunto do plano**: banner com o assunto ativo, contagem de questões, troca rápida entre AOCP / banco geral / todas e botão para voltar ao plano. Os filtros de banca, disciplina, prova e dificuldade continuam funcionando dentro do recorte do assunto.
- **Correção imediata**, sem repetição, filtros facetados, pular/voltar, atalhos de teclado, dificuldade 1–5 (global), anotação por questão (da conta) e relato de erro.

### Suas estatísticas (`/minhas-estatisticas`)

- Requer login. Mostra questões respondidas, acertos, erros, aproveitamento, tentativas e anotações; temas/ disciplinas com desempenho; lista das questões respondidas e anotações.
- Progresso local do navegador é importado para a conta ao entrar.

### Painel de análise (`/dashboard`)

- Visão geral do banco, alta incidência (tiers e score), tópicos/subtópicos com questões, busca sem acento, filtros combináveis, export CSV e cópia de IDs. Funciona com o catálogo SQLite gerado no build.

### Conta (`/entrar`)

- Login e criação de conta com e-mail/senha e Google (Firebase Authentication), redefinição de senha por e-mail.

---

## Arquitetura

```
Navegador
  ├── /            SPA de prática (app.js) — filtros, modo assunto do plano, progresso local e/ou da conta
  ├── /plano       Plano de Estudos ASB (plano.js) — assuntos, cronograma, guia, prática por assunto
  ├── /farmaceutico  Plano de Estudos Farmacêutico Bioquímico (mesmo plano.js) — assuntos, cronograma, guia
  ├── /dashboard   painel de análise (dashboard.js)
  ├── /minhas-estatisticas  estatísticas da conta (minhas.js)
  └── /entrar      login e cadastro (entrar.js)
        │  fetch JSON + Bearer <JWT de acesso>
        ▼
Flask (1 worker gunicorn, 4 threads, 256 MB, scale-to-zero no Fly.io)
  ├── questões: questoes.json → payload enxuto pré-comprimido no build (dados/questoes.payload.json.gz)
  ├── catálogo: dados/seed.sqlite gerado no build (questões, classificação, tópicos, subtópicos)
  ├── planos: plano_dados/plano.json (ASB) + plano_dados/plano_farmaceutico.json (Farmacêutico) + plano_dados/plano_questoes.json (ASB) + resumo de contagens
  ├── dados persistentes: SQLite em /data/app.db (volume Fly de 1 GB)
  └── autenticação: Firebase Authentication (API REST do Identity Toolkit) + sessão própria (JWT + refresh)
        │
        ├── Volume Fly (/data)   usuários, sessões, respostas, anotações, avaliações, reportes, estado do plano
        └── Firebase Auth        credenciais (e-mail/senha e Google) e e-mail de redefinição
```

Decisões que valem registrar:

- **O JSON bruto não é lido em tempo de execução.** `scripts/gerar_payload.py` gera o payload servido em `/api/questoes`; `scripts/gerar_banco_sqlite.py` gera o catálogo SQLite. O container sobe rápido e usa pouca memória (~60–90 MB).
- **SQLite em vez de Postgres gerenciado.** O projeto Supabase usado antes foi removido/pausado e deixou de existir; além disso, um Postgres extra no Fly custaria mais caro. O app usa um arquivo SQLite em um volume de 1 GB (~US$ 0,15/mês), mantendo o custo total bem abaixo de US$ 5. O catálogo é sincronizado a partir do seed a cada build em que os dados estáticos mudam, preservando os dados dos usuários.
- **A dificuldade é global; a anotação é da conta.** As notas ajudam a ranquear as questões para todos; anotações são pessoais.
- **A sessão é nossa** (JWT curto + refresh rotativo em cookie `httpOnly`), mas a **senha é do Firebase**.
- **O plano é público** para leitura; o progresso sincronizado exige login (visitantes usam `localStorage`).

---

## Como rodar localmente

Pré-requisitos: Python 3.12+ e, opcionalmente, credenciais Firebase para testar login. Sem Firebase o login fica indisponível, mas questões, plano (visitante), painel e estatísticas de conta via token local funcionam.

```bash
python -m venv .venv
.venv\Scripts\activate            # Windows

pip install -r requirements.txt

# gera os artefatos do banco (o Docker também roda no build)
python scripts/gerar_payload.py
python scripts/gerar_banco_sqlite.py

# opcional: banco SQLite em outro caminho (padrão local: dados/app.db)
set APP_DB_PATH=C:\caminho\app.db

# variáveis de ambiente (exemplo)
set JWT_SECRET=um-segredo-bem-grande
set FIREBASE_API_KEY=...          # chave pública do app web do Firebase
set FIREBASE_PROJECT_ID=...
set FIREBASE_APP_ID=...

python app.py                     # http://127.0.0.1:8080
```

No primeiro start o catálogo (`dados/seed.sqlite`) é copiado/sincronizado para o banco do app automaticamente.

---

## Variáveis de ambiente e segredos

| Variável | Obrigatória | Para que serve |
|---|---|---|
| `JWT_SECRET` | sim | assinatura dos tokens de acesso (HS256) |
| `FIREBASE_API_KEY` | sim (para login) | chave pública do app web do Firebase, usada na API REST do Identity Toolkit |
| `FIREBASE_PROJECT_ID` | sim (para login) | id do projeto Firebase |
| `FIREBASE_APP_ID` | não | id do app web do Firebase (usado pelo SDK no login com Google) |
| `APP_DB_PATH` | não | caminho do SQLite; no container usa `/data/app.db` (volume) e localmente `dados/app.db` |
| `APP_DATA_DIR` | não | diretório do volume (padrão `/data`, se existir) |
| `PERMITIR_GERAR_PAYLOAD` | não | `0` no container: falha com erro claro se os artefatos faltarem |
| `PORT` | não | porta do servidor (padrão 8080) |

No Fly.io os valores ficam em segredos:

```bash
fly secrets set JWT_SECRET="..." FIREBASE_API_KEY="..." FIREBASE_PROJECT_ID="..." FIREBASE_APP_ID="..."
```

> **Nunca versione credenciais.** O JSON da conta de serviço do Firebase
> (`*firebase-adminsdk*.json`) está no `.gitignore` e no `.dockerignore`. Ele só é usado pelo script de
> administração `scripts/configurar_firebase.py` (rodado da sua máquina), não pela aplicação.

---

## Banco de dados

O SQLite (`scripts/schema.sqlite.sql`) tem:

**Catálogo (gerado no build, sincronizado a partir de `dados/seed.sqlite`):**

| Tabela | Conteúdo |
|---|---|
| `questoes` | espelho do `questoes.json` (16.253 linhas) + `enunciado_busca` (sem acento) |
| `questoes_classificacao` | disciplina de análise, tópico, subtópico, formato, comando, score/tier — inclui as questões AOCP |
| `topicos` / `subtopicos` | incidência pré-calculada (score, tier, por ano, top bancas, termos) |

**Dados persistentes (no volume `/data/app.db`):**

| Tabela | Conteúdo |
|---|---|
| `avaliacoes` | dificuldade 1–5 por questão (**global**) |
| `anotacoes` | anotações por usuário e questão |
| `respostas` | histórico de respostas por usuário (append-only) |
| `usuarios` | contas (e-mail, nome, `firebase_uid`) |
| `sessoes` | refresh tokens (hash, expiração, revogação) |
| `reportes` | relatos de erro (texto opcional) |
| `plano_estado` | estado do plano de estudos do **ASB** por usuário (JSON: progresso + anotações + sub-assuntos marcados) |
| `plano_estado_farmaceutico` | estado do plano de estudos do **Farmacêutico** por usuário (mesmo formato, separado do ASB) |
| `meta` | controle interno (hash do seed sincronizado) |

---

## Atualizando o banco de questões e o plano

- **Questões**: substitua `questoes.json` (mesmo formato) e rode `python scripts/gerar_payload.py` e `python scripts/gerar_banco_sqlite.py`.
- **Planos**: os dados ficam em `plano_dados/`:
  - `plano.json` — conteúdo dos 30 assuntos do ASB (incluindo `subassuntos`, os sub-assuntos marcáveis com seus pontos, e `estudo_obs`, as observações de apoio), cronograma e guia;
  - `plano_farmaceutico.json` — conteúdo dos 39 assuntos do Farmacêutico Bioquímico (35 específicos + 4 básicas), com `subassuntos`, `estudo_obs`, fontes, cronograma e guia (gerado por `scripts/gerar_dados_plano_app.py --cargo farmaceutico` no workspace `Concurso`; os links locais do guia são substituídos pelos 3 links públicos do edital/AOCP/Prefeitura antes de copiar para cá);
  - `plano_questoes.json` — mapa assunto → IDs de questões AOCP e do banco geral (somente ASB; o Farmacêutico não usa o banco de questões deste app);
  - `classificacao.json.gz` — classificação/incidência por questão (banco geral + AOCP);
  - `topicos.json.gz` — tópicos e subtópicos de incidência.
  Os artefatos atuais foram gerados a partir do plano em Markdown, do corpus AOCP ASB (7 provas, 283 questões) e da análise do banco geral (15.970 questões). O app calcula as contagens exibidas (plano e prática) apenas com questões presentes no payload válido.
- **AOCP**: as 283 questões AOCP de ASB foram incorporadas ao `questoes.json` (banca `AOCP`, disciplinas conforme o bloco do edital) e classificadas com `banca_canonica = AOCP`, `disciplina_analise` do bloco e `topico`/`subtopico` do painel (`topico_asb`).

---

## Autenticação e sessão

- **Cadastro/login**: o backend chama a API REST do Firebase; a senha nunca é armazenada no app.
- **Login com Google**: o navegador usa o SDK do Firebase e envia o ID token para `POST /api/auth/google`.
- **Token de acesso**: JWT HS256 (`sub`, `email`, `nome`, `tipo=acesso`), validade de **30 minutos**, em memória no navegador.
- **Refresh token**: string aleatória de 256 bits, hash SHA-256 na tabela `sessoes`, cookie `httpOnly` (`Secure` em HTTPS, `SameSite=Lax`, `path=/api/auth`), validade de **30 dias**.
- **Rotação**: cada `/api/auth/refresh` revoga o token usado e emite um novo.
- **Logout**: revoga a sessão no banco e limpa o cookie.

---

## API

Públicas:

| Rota | Descrição |
|---|---|
| `GET /api/questoes` | payload do banco de questões (gzip, `ETag`, cache de 1 dia) |
| `GET /api/avaliacoes` | mapa `questao_id → nota` (dificuldade global) |
| `POST /api/avaliacoes` · `DELETE /api/avaliacoes/<id>` | salva/remove dificuldade |
| `POST /api/reportes` | registra relato de erro (descrição opcional) |
| `GET /api/plano/questoes/<assunto>` | IDs e metadados do assunto do plano ASB (AOCP + banco geral), para a prática |
| `GET /farmaceutico` · `/plano-farmaceutico` | página do Plano de Estudos do Farmacêutico Bioquímico (`/plano-farmaceutico` redireciona para `/farmaceutico`) |
| `GET /api/dashboard/*` | `resumo`, `topicos`, `estatisticas`, `questoes`, `questao/<id>`, `ids`, `export.csv` |
| `GET /healthz` | health check |

De conta (`Authorization: Bearer <token>`):

| Rota | Descrição |
|---|---|
| `POST /api/auth/registrar` · `/login` · `/google` · `/refresh` · `/logout` · `/senha` · `GET /api/auth/eu` | sessão |
| `GET/POST/DELETE /api/anotacoes[/<id>]` | anotações do usuário por questão |
| `GET/POST/DELETE /api/minhas/respostas` | histórico de respostas (e `POST /lote` para importar o progresso local) |
| `GET /api/minhas/resumo` · `/questoes` · `/anotacoes` | estatísticas pessoais |
| `GET/PUT /api/plano/estado` | estado do plano de estudos do ASB (progresso + anotações + sub-assuntos marcados) para sincronizar entre aparelhos |
| `GET/PUT /farmaceutico/api/plano/estado` | estado do plano de estudos do Farmacêutico (mesmo formato; valida somente IDs `far-*`; grava em `plano_estado_farmaceutico`) |

---

## Deploy e custo no Fly.io

- App: `app-questoes-concurso` (org `samuel-marafigo`), região `iad`, **1 máquina** `shared-cpu-1x` 256 MB, `auto_stop_machines = "stop"`, `min_machines_running = 0` — **escala para zero** quando ninguém usa. (A região `gru` deixou de aceitar novos volumes/máquinas; o volume e a máquina foram migrados para `iad`.)
- Volume: `app_questoes_data` (1 GB, `iad`, montado em `/data`) para o SQLite. Custo aproximado: **US$ 0,15/mês** (o volume de 1 GB tem 744 GB-horas × US$ 0,0002083/GB-hora). A máquina só é cobrada enquanto ligada; com uso pessoal o custo fica em centavos e o total da organização permanece bem abaixo de US$ 5.
- **Automático (GitHub Actions)** — `.github/workflows/deploy.yml` roda em todo push para `main`: valida Python/JS, gera os artefatos, faz `flyctl deploy --remote-only --ha=false` e verifica `/healthz`. Usa o segredo `FLY_API_TOKEN` do repositório.
- **Manual:**

```bash
fly volumes create app_questoes_data -a app-questoes-concurso -r iad -s 1 --yes   # só na primeira vez
fly deploy --ha=false
fly logs --app app-questoes-concurso
```

Para acompanhar o custo: `fly billing -o samuel-marafigo` e `fly billing usage --by app -o samuel-marafigo`; o alerta de gastos da organização está configurado em **US$ 4,00** (`fly billing alert set 4 -o samuel-marafigo`, avisa por e-mail a 90% = US$ 3,60 e a 100% = US$ 4,00).

---

## Testes

- `python -m compileall app.py questoes_bank.py scripts`
- `node --check static/js/*.js`
- Validação dos artefatos: `python scripts/gerar_payload.py && python scripts/gerar_banco_sqlite.py`
- Testes de API e de navegador (Playwright/Chrome) foram executados localmente cobrindo: páginas, payload, avaliações, reportes, painel, estatísticas da conta, plano visitante, prática por assunto (AOCP, banco geral, básicas e gaps), sincronização do plano com a conta e persistência. Para o Farmacêutico: `/farmaceutico` (39 assuntos, sem filtro de gaps, sem bloco de prática), sub-assuntos, anotações, exportação, cronograma, guia, isolamento de `localStorage` e de tabela/API de sincronização em relação ao ASB, e alias `/plano-farmaceutico`.

Sintaxe: veja também `.github/workflows/deploy.yml`.

---

## Estrutura de arquivos

```
app.py                        Flask: rotas, sessão, regras de negócio, SQLite e endpoints do plano
questoes_bank.py              leitura do questoes.json e artefatos pré-gerados
questoes.json                 banco bruto de questões (fonte; inclui as 283 questões AOCP)
plano_dados/
  plano.json                  plano de estudos ASB (30 assuntos, cronograma, guia)
  plano_farmaceutico.json     plano de estudos Farmacêutico Bioquímico (39 assuntos, cronograma, guia)
  plano_questoes.json         mapa assunto → IDs AOCP / banco geral (ASB)
  classificacao.json.gz       classificação e incidência por questão
  topicos.json.gz             tópicos e subtópicos de incidência
dados/                        artefatos gerados no build (payload, ids, seed.sqlite, app.db local) — fora do git
templates/
  index.html                  SPA de prática
  plano.html                  página dos Planos de Estudos (ASB em /plano e Farmacêutico em /farmaceutico)
  dashboard.html              painel de análise
  minhas_estatisticas.html    estatísticas da conta
  entrar.html                 login e cadastro
static/
  css/app.css                 tema e componentes base (compartilhados)
  css/plano.css               estilos do Plano de Estudos
  css/dashboard.css           componentes do painel e das estatísticas
  js/auth.js                  sessão no navegador (JWT em memória + refresh)
  js/app.js                   prática (com modo assunto do plano)
  js/plano.js                 Planos de Estudos ASB e Farmacêutico (localStorage + sincronização da conta por cargo)
  js/dashboard.js             painel
  js/minhas.js                estatísticas
  js/entrar.js                login/cadastro (e-mail/senha e Google)
  js/tema.js                  tema claro/escuro compartilhado
scripts/
  schema.sqlite.sql           DDL completo do SQLite (catálogo + dados persistentes)
  gerar_payload.py            gera dados/questoes.payload.json.gz e ids válidos
  gerar_banco_sqlite.py       gera dados/seed.sqlite (catálogo)
  configurar_firebase.py      administração do Firebase (conta de serviço, opcional)
Dockerfile · fly.toml · requirements.txt
.github/workflows/deploy.yml  deploy automático no Fly.io
```

---

## Avisos

- As notas de dificuldade são **globais** (ajudam a ranquear as questões para todos os usuários).
- Anotações, respostas e progresso do plano são **por conta** (ou apenas no navegador, sem login) e separados por cargo (ASB × Farmacêutico); os relatos de erro são públicos.
- O banco de questões vem de provas públicas e passa por extração automática — erros podem existir; use o botão “Reportar erro” na questão. Algumas questões AOCP de Língua Portuguesa dependem de texto-base que não está incluído no corpus extraído.
