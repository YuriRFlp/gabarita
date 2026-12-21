# Scripts de extração de provas

Leem os PDFs oficiais e montam os arquivos de prova. Só o código fica neste repositório: PDFs, configs, intermediários e provas ficam na **pasta do banco**, fora do Git (ADR-025). Quem os usa é a skill `exam-extractor` e o dono do projeto.

## Pré-requisitos
- Python 3.8 ou mais novo.
- `poppler-utils` (`pdftotext`, `pdftoppm`).
- As dependências Python num ambiente virtual **fora do repositório** (o modo isolado `-I` não enxerga pacotes instalados com `pip install --user`):

```bash
python3 -m venv ~/.venvs/question-bank
~/.venvs/question-bank/bin/pip install -r tools/question-bank/requirements.txt
```

## Linha de comando
```bash
~/.venvs/question-bank/bin/python -I tools/question-bank/<script>.py --bank <pasta do banco> <argumentos>
```

`--bank` é obrigatório. Todos os outros caminhos, inclusive os escritos nos configs, são **relativos à pasta do banco**: caminho absoluto, caminho que sai da pasta e pasta versionada são recusados antes de qualquer escrita.

## Pasta do banco
```
papers/<id>.json        arquivos de prova (fonte para a carga)
config/<id>.json        configs de extração
config/parser/*.json    configs do separador de questões
sources/<id>/*.pdf      PDFs oficiais (caderno, gabaritos, recursos)
work/<id>/              intermediários e cópias anteriores; podem ser apagados
assets/                 figuras
reports/                relatórios
```

## Ordem dos scripts
| Passo | Script | Argumentos |
|---|---|---|
| 1. Texto do caderno | `layout.py` (ou `cols.py`) | `caderno.pdf texto.txt [opções]` |
| 2. Questões | `parse_mc.py` | `texto.txt config/parser/<banca>.json partes.json` |
| 2. Itens Certo/Errado | `parse_cebraspe.py` | `texto.txt primeiro último partes.json` |
| Conferência visual (Cebraspe) | `review_cebraspe.py` | `partes.json` |
| 3. Prova (formato 1.0) | `build_mc.py` ou `build_cebraspe.py` | `config/<id>.json papers/<id>.json` |
| 4. Formato 1.1 | `npm run bank:migrate-schema -- --bank <pasta>` | |
| 5. Fidelidade ao PDF | `check_fidelity.py` | `papers/<id>.json sources/<id>/caderno.pdf …` |
| Trecho de código indentado | `mono_block.py` | `caderno.pdf página "primeira linha" "última linha" [L\|R\|F]` |

Os builders gravam figuras em `assets/` e o registro de hífens em `work/`, na raiz da pasta do banco. No `mono_block.py`, use `--` antes de uma linha que comece com `-`.

`keys.py`, `textutil.py` e `bank_paths.py` são bibliotecas dos demais.
