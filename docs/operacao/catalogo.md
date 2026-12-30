# Runbook do catálogo

Como manter o catálogo de tribunais, concursos e cargos (SPEC-008, ADR-015, ADR-016) e gravar o perfil de alvos do dono. O catálogo é dado versionado: muda por pull request, nunca pela aplicação.

## 1. Radar mensal
Uma vez por mês, na `main` atualizada:
```bash
npm run catalog:check
```
O comando lê os arquivos de `data/catalog/exams/` e lista:
- os links de edital e de fonte que não respondem (só 2xx e 3xx valem, em até 10 s);
- os concursos conferidos há mais de 90 dias.

| Código de saída | Significado |
|---|---|
| 0 | Nenhum problema |
| 1 | Há link ou concurso a conferir, ou o catálogo é inválido |
| 2 | Nenhum servidor respondeu: provavelmente falta rede |

Link com falha não é prova de link quebrado: alguns sites recusam acesso automático ou têm o certificado incompleto (caso do TJRJ, `UNABLE_TO_VERIFY_LEAF_SIGNATURE`). Abra no navegador antes de trocar. O comando não procura editais novos: veja também a página de concursos de cada tribunal (`source_url`).

## 2. Edital novo, retificação ou mudança de situação
1. Crie ou edite `data/catalog/exams/<id>.json`: situação, banca, `notice_url`, `source_url` e `verified_at` com a data de hoje. Só registre o que a fonte diz; o que faltar fica `null`.
2. Edital novo ou retificado: some 1 a `revision`.
3. Programa lido no edital: a matriz `incidence` completa no cargo. Sem edital novo: `incidence_basis` com o cargo da edição anterior do mesmo tribunal. Nunca os dois.
4. Gere e confira:
   ```bash
   npm run seed:generate
   npm test
   npm run catalog:check
   ```
5. Abra o PR. Depois do merge, aplique o seed em produção pelo [runbook de implantação](implantacao.md), seção 3, passo 5.

Se só a conferência mudou (nada novo na fonte), basta atualizar `verified_at` e gerar o seed.

## 3. Perfil de alvos do dono
Grava em `user_targets` os cargos que o dono estuda. O arquivo tem o e-mail dele e fica em `data/private/`, ignorado pelo Git; o script recusa caminho versionado.
```json
{
  "email": "dono@example.com",
  "targets": [
    { "exam_position_id": "trt4__analyst_it", "weight": 10, "enrolled": true },
    { "exam_position_id": "trt3_2__analyst_it", "weight": 5 }
  ]
}
```
- `weight`: inteiro de 0 a 10, relativo; a fatia é o peso sobre a soma.
- `enrolled`: só com edital publicado. `estimated_exam_date` (AAAA-MM-DD): só antes dele. Os dois são opcionais.

Confira as fatias, sem conectar ao banco:
```bash
npm run owner:targets -- --file data/private/owner-targets.json --dry-run
```
Para gravar em produção, o seed com esses cargos já precisa estar aplicado. Faça antes um `npm run backup`, defina `SUPABASE_DB_PASSWORD` na sessão ([implantação](implantacao.md), seção 1), tenha o certificado `supabase/prod-ca-2021.crt` ([carga do banco](carga-do-banco-de-questoes.md), seção 1) e rode sem `--dry-run`; o script pede o identificador do projeto. Ao terminar, `unset SUPABASE_DB_PASSWORD`. Com `--local`, grava no Supabase local.

**Os alvos passam a ser exatamente os do arquivo:** cargo que não está nele é removido dos alvos desse usuário. Rodar de novo com o mesmo arquivo não muda nada, e os outros usuários não são afetados.
