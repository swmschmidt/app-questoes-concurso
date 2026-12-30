-- Esquema SQLite do app (catálogo gerado no build + dados persistentes no volume).
-- Catálogo: recriado/sincronizado a partir de dados/seed.sqlite quando o seed muda.
create table if not exists questoes (
  id text primary key,
  prova_slug text,
  banca text,
  orgao text,
  ano integer,
  cargo text,
  disciplina text,
  numero integer,
  enunciado text not null,
  enunciado_busca text,
  alternativas text not null,
  gabarito text,
  status text,
  extracao text,
  fonte text
);

create index if not exists questoes_disciplina_idx on questoes (disciplina);
create index if not exists questoes_banca_idx on questoes (banca);
create index if not exists questoes_prova_slug_idx on questoes (prova_slug);
create index if not exists questoes_status_idx on questoes (status);
create index if not exists questoes_ano_idx on questoes (ano);

create table if not exists questoes_classificacao (
  questao_id text primary key,
  banca_canonica text,
  uf text,
  disciplina_analise text,
  topico text,
  subtopico text,
  subtopico_nome text,
  tipo_formato text,
  tipo_comando text,
  incidencia_score real,
  incidencia_tier text,
  alta_incidencia integer not null default 0
);

create index if not exists classificacao_topico_idx on questoes_classificacao (topico);
create index if not exists classificacao_subtopico_idx on questoes_classificacao (topico, subtopico);
create index if not exists classificacao_disciplina_idx on questoes_classificacao (disciplina_analise);
create index if not exists classificacao_banca_idx on questoes_classificacao (banca_canonica);
create index if not exists classificacao_tier_idx on questoes_classificacao (incidencia_tier);
create index if not exists classificacao_alta_idx on questoes_classificacao (alta_incidencia);

create table if not exists topicos (
  id text primary key,
  nome text not null,
  grupo text,
  n integer not null default 0,
  n_corretas integer not null default 0,
  bruto real,
  bonus real,
  score real,
  score_norm real,
  tier text,
  por_ano text not null default '{}',
  top_bancas text not null default '[]',
  termos text not null default '[]'
);

create table if not exists subtopicos (
  topico_id text not null,
  id text not null,
  nome text not null,
  n integer not null default 0,
  n_corretas integer not null default 0,
  score real,
  tier text,
  por_ano text not null default '{}',
  top_bancas text not null default '[]',
  termos text not null default '[]',
  ids_exemplo text not null default '[]',
  primary key (topico_id, id)
);

-- Dados persistentes (ficam no volume /data/app.db)
create table if not exists meta (
  chave text primary key,
  valor text
);

create table if not exists avaliacoes (
  questao_id text primary key,
  nota integer not null check (nota between 1 and 5),
  criado_em text not null,
  atualizado_em text not null
);

create index if not exists avaliacoes_nota_idx on avaliacoes (nota);

create table if not exists reportes (
  id integer primary key autoincrement,
  questao_id text not null,
  descricao text,
  criado_em text not null
);

create index if not exists reportes_questao_id_idx on reportes (questao_id);
create index if not exists reportes_criado_em_idx on reportes (criado_em desc);

create table if not exists usuarios (
  id integer primary key autoincrement,
  email text not null,
  nome text,
  firebase_uid text,
  criado_em text not null,
  ultimo_acesso_em text
);

create unique index if not exists usuarios_email_idx on usuarios (lower(email));
create unique index if not exists usuarios_firebase_uid_idx on usuarios (firebase_uid) where firebase_uid is not null;

create table if not exists sessoes (
  id integer primary key autoincrement,
  usuario_id integer not null references usuarios (id) on delete cascade,
  token_hash text not null unique,
  criado_em text not null,
  expira_em text not null,
  revogado_em text,
  user_agent text
);

create index if not exists sessoes_usuario_idx on sessoes (usuario_id);

create table if not exists respostas (
  id integer primary key autoincrement,
  usuario_id integer not null references usuarios (id) on delete cascade,
  questao_id text not null,
  escolha text,
  acerto integer not null default 0,
  criado_em text not null
);

create index if not exists respostas_usuario_questao_idx on respostas (usuario_id, questao_id);
create index if not exists respostas_usuario_criado_idx on respostas (usuario_id, criado_em desc);
create index if not exists respostas_usuario_acerto_idx on respostas (usuario_id, acerto);

create table if not exists anotacoes (
  id integer primary key autoincrement,
  usuario_id integer not null references usuarios (id) on delete cascade,
  questao_id text not null,
  texto text not null,
  criado_em text not null,
  atualizado_em text not null,
  unique (usuario_id, questao_id)
);

create index if not exists anotacoes_atualizado_em_idx on anotacoes (atualizado_em desc);

create table if not exists plano_estado (
  usuario_id integer primary key references usuarios (id) on delete cascade,
  estado text not null,
  atualizado_em text not null
);

-- Estado do Plano de Estudos do Farmacêutico Bioquímico (412) — separado do ASB (101)
create table if not exists plano_estado_farmaceutico (
  usuario_id integer primary key references usuarios (id) on delete cascade,
  estado text not null,
  atualizado_em text not null
);
