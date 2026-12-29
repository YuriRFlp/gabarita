# ADR-004 — Taxonomia em JSON versionado como fonte da verdade

**Status:** aceito; estendido pelo [ADR-015](ADR-015-catalogo-de-tribunais-e-pesos-zerados.md) em 2026-12-28 · **Data:** 2026-11-16

> **Nota (2026-12-28, SPEC-008, P-3).** O princípio continua: JSON versionado como fonte e seed gerado e idempotente. Mudaram os arquivos e a ferramenta: a fonte passa a ser `data/catalog/` e `data/taxonomy/`, no lugar do arquivo único `data/seed/court_it_taxonomy_vX.Y.json`, e o gerador passa a ser `scripts/generate-seed.ts` (`npm run seed:generate`), no lugar do `scripts/generate_seed.py`.

## Contexto
A taxonomia e a matriz de incidência vêm da leitura de editais e mudam a cada novo edital.

## Decisão
Manter `data/seed/court_it_taxonomy_vX.Y.json` no repositório como fonte da verdade. O `supabase/seed.sql` é gerado por `scripts/generate_seed.py` e é idempotente. As chaves do JSON seguem em inglês (ADR-007); os valores textuais (nomes, critérios) e os ids continuam em português.

## Consequências
- Mudanças na taxonomia ficam revisáveis no histórico do Git.
- Atualizar após um novo edital = editar o JSON, subir a versão e regenerar o seed.
- Ids de assunto são estáveis; renomear um assunto não quebra respostas e cartões já gravados.
