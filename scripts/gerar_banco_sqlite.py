"""Gera o seed SQLite (catálogo) usado pelo app no build da imagem.

Uso:
    python scripts/gerar_banco_sqlite.py [--origem questoes.json] [--dados plano_dados] [--destino dados/seed.sqlite]

Lê:
  - questoes.json                         (banco de questões, inclui AOCP)
  - plano_dados/classificacao.json.gz     (classificação + incidência por questão)
  - plano_dados/topicos.json.gz           (tópicos e subtópicos)
  - scripts/schema.sqlite.sql             (DDL)
"""

from __future__ import annotations

import argparse
import gzip
import json
import re
import sqlite3
import sys
import unicodedata
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
SCHEMA = Path(__file__).resolve().parent / "schema.sqlite.sql"


def texto(valor):
    return "" if valor is None else str(valor)


def inteiro(valor):
    try:
        return int(valor)
    except (TypeError, ValueError):
        return None


def normalizar_busca(valor: str) -> str:
    sem_acento = unicodedata.normalize("NFKD", valor or "")
    sem_acento = "".join(caractere for caractere in sem_acento if not unicodedata.combining(caractere))
    return re.sub(r"\s+", " ", sem_acento.lower()).strip()


def carregar_gz(caminho: Path):
    return json.loads(gzip.decompress(caminho.read_bytes()).decode("utf-8"))


def gerar_seed(origem: Path, dados: Path, destino: Path) -> dict:
    if not origem.exists():
        raise FileNotFoundError(f"arquivo não encontrado: {origem}")
    classificacao_path = dados / "classificacao.json.gz"
    topicos_path = dados / "topicos.json.gz"
    for caminho in (classificacao_path, topicos_path):
        if not caminho.exists():
            raise FileNotFoundError(f"arquivo não encontrado: {caminho}")

    if destino.exists():
        destino.unlink()
    destino.parent.mkdir(parents=True, exist_ok=True)

    with origem.open(encoding="utf-8") as arquivo:
        questoes = json.load(arquivo)
    classificacao = carregar_gz(classificacao_path)
    topicos = carregar_gz(topicos_path)

    conexao = sqlite3.connect(str(destino))
    conexao.executescript(SCHEMA.read_text(encoding="utf-8"))

    linhas_questoes = []
    for item in questoes:
        alternativas = {str(letra): texto(conteudo) for letra, conteudo in (item.get("alternativas") or {}).items()}
        enunciado = texto(item.get("enunciado"))
        linhas_questoes.append(
            (
                texto(item.get("id")),
                texto(item.get("prova_slug")),
                texto(item.get("banca")),
                texto(item.get("orgao")),
                inteiro(item.get("ano")),
                texto(item.get("cargo")),
                texto(item.get("disciplina")),
                inteiro(item.get("numero")),
                enunciado,
                normalizar_busca(enunciado),
                json.dumps(alternativas, ensure_ascii=False),
                texto(item.get("gabarito")),
                texto(item.get("status")),
                json.dumps(item.get("extracao") or {}, ensure_ascii=False),
                json.dumps(item.get("fonte") or {}, ensure_ascii=False),
            )
        )
    conexao.executemany(
        "insert into questoes (id, prova_slug, banca, orgao, ano, cargo, disciplina, numero, enunciado, "
        "enunciado_busca, alternativas, gabarito, status, extracao, fonte) values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        linhas_questoes,
    )

    linhas_classificacao = [
        (
            c["questao_id"],
            c.get("banca_canonica"),
            c.get("uf"),
            c.get("disciplina_analise"),
            c.get("topico"),
            c.get("subtopico"),
            c.get("subtopico_nome"),
            c.get("tipo_formato"),
            c.get("tipo_comando"),
            c.get("incidencia_score"),
            c.get("incidencia_tier"),
            1 if c.get("alta_incidencia") else 0,
        )
        for c in classificacao
    ]
    conexao.executemany(
        "insert into questoes_classificacao (questao_id, banca_canonica, uf, disciplina_analise, topico, subtopico, "
        "subtopico_nome, tipo_formato, tipo_comando, incidencia_score, incidencia_tier, alta_incidencia) "
        "values (?,?,?,?,?,?,?,?,?,?,?,?)",
        linhas_classificacao,
    )

    conexao.executemany(
        "insert into topicos (id, nome, grupo, n, n_corretas, bruto, bonus, score, score_norm, tier, por_ano, top_bancas, termos) "
        "values (?,?,?,?,?,?,?,?,?,?,?,?,?)",
        [
            (
                t["id"],
                t.get("nome") or t["id"],
                t.get("grupo"),
                int(t.get("n") or 0),
                int(t.get("n_corretas") or 0),
                t.get("bruto"),
                t.get("bonus"),
                t.get("score"),
                t.get("score_norm"),
                t.get("tier"),
                json.dumps(t.get("por_ano") or {}, ensure_ascii=False),
                json.dumps(t.get("top_bancas") or [], ensure_ascii=False),
                json.dumps(t.get("termos") or [], ensure_ascii=False),
            )
            for t in topicos["topicos"]
        ],
    )
    conexao.executemany(
        "insert into subtopicos (topico_id, id, nome, n, n_corretas, score, tier, por_ano, top_bancas, termos, ids_exemplo) "
        "values (?,?,?,?,?,?,?,?,?,?,?)",
        [
            (
                s["topico"],
                s["id"],
                s.get("nome") or s["id"],
                int(s.get("n") or 0),
                int(s.get("n_corretas") or 0),
                s.get("score"),
                s.get("tier"),
                json.dumps(s.get("por_ano") or {}, ensure_ascii=False),
                json.dumps(s.get("top_bancas") or [], ensure_ascii=False),
                json.dumps(s.get("termos") or [], ensure_ascii=False),
                json.dumps(s.get("ids_exemplo") or [], ensure_ascii=False),
            )
            for s in topicos["subtopicos"]
        ],
    )

    conexao.commit()
    conexao.execute("vacuum")
    conexao.close()
    return {
        "questoes": len(linhas_questoes),
        "classificacao": len(linhas_classificacao),
        "topicos": len(topicos["topicos"]),
        "subtopicos": len(topicos["subtopicos"]),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Gera dados/seed.sqlite a partir do banco e da análise")
    parser.add_argument("--origem", default=str(RAIZ / "questoes.json"))
    parser.add_argument("--dados", default=str(RAIZ / "plano_dados"))
    parser.add_argument("--destino", default=str(RAIZ / "dados" / "seed.sqlite"))
    args = parser.parse_args()

    try:
        resumo = gerar_seed(Path(args.origem), Path(args.dados), Path(args.destino))
    except Exception as erro:
        print(f"erro ao gerar seed: {erro}", file=sys.stderr)
        return 2
    print(
        f"seed: {resumo['questoes']} questões | {resumo['classificacao']} classificações | "
        f"{resumo['topicos']} tópicos | {resumo['subtopicos']} subtópicos"
    )
    print(f"artefato em {args.destino}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
