# ADR-030 — Implantação automática em produção, com segredo no ambiente protegido do GitHub

**Status:** aceito (dono, 2026-12-30) · **Data:** 2026-12-30 · **Origem:** [SPEC-025](../specs/SPEC-025-implantacao-automatica.md) · **Substitui em parte:** [ADR-008](ADR-008-implantacao-e-backup-locais.md) (itens Código, Migrações, Ordem e Segredos; do item Backup, só a cópia feita antes da migração) e [ADR-014](ADR-014-multiusuario-e-lgpd.md) § A.2 (só a frase que diz que o seed grava como dono do banco)

## Contexto
O dono quer automatizar o fluxo inteiro, inclusive o que toca a produção, e aprovou em 2026-12-30 guardar a senha do banco no ambiente protegido `production` do GitHub. O ADR-008 proíbe isso, porque o repositório é público e um workflow alterado por engano poderia expor a senha. Ele também previa reavaliar a decisão num ADR novo.

O que mudou desde então:
- O merge depende de todas as suítes (ADR-029).
- Existe uma regra que protege a `main`.
- O segredo de um ambiente do GitHub só chega a jobs que rodam na branch permitida, e o repositório público tem esse recurso no plano gratuito.

O que não mudou: quem controla o código que roda com a senha controla o banco. Migrações e testes pgTAP rodam como `postgres` e também são código. Além disso, a conta de demonstração tem senha pública no `README.md`, então um erro de RLS em produção expõe dados a qualquer pessoa.

## Decisão
1. **A implantação roda no GitHub Actions**, num workflow separado do CI, só para commit da `main` com o CI verde.
2. **Os segredos ficam no ambiente `production`**, restrito à `main`, e são gravados pelo dono direto no GitHub. Cada um é entregue só ao passo que o usa. O `ci.yml` continua sem segredo.
3. **O agente tem identidade própria, sem administração**, e a máquina onde ele roda não guarda credencial do dono. Sem isso, nenhum segredo é gravado.
4. **O dono aprova, por CODEOWNERS e ruleset, todo PR que altere código executado com privilégio:** workflows, scripts, dependências, configuração do Supabase, **todas** as migrações e os testes pgTAP. O resto pode seguir sem aprovação.
5. **O seed usa um papel de banco limitado** às tabelas que ele grava. A senha principal fica para migração, backup e pgTAP remoto.
6. **A migração vai antes do código.** A Vercel gera o build no merge, mas só o publica depois que a implantação marcar o commit como liberado.
7. **Sem backup, não há migração.** A cópia é criptografada no runner com a chave pública do dono e enviada a um repositório privado. A chave privada nunca entra no GitHub.
8. **Reverter é decisão do dono.** O workflow para e avisa. Não restaura banco nem volta versão sozinho.

O `db:push` manual, com confirmação digitada, continua como contingência. O backup semanal manual do ADR-008 também continua.

## Alternativas consideradas
- **Manter a migração manual (ADR-008):** é o mais seguro para a senha, mas todo PR com banco espera o dono na máquina dele.
- **Aprovar só as migrações destrutivas:** exige um detector confiável, e detector por texto não é barreira de segurança. Uma linha de `grant` não é destrutiva e pode expor o banco inteiro.
- **Aprovar cada execução no ambiente, sem CODEOWNERS:** é mais simples, mas o dono aprova uma execução, não um diff. Fica como reforço temporário nas primeiras implantações.
- **Token de acesso do Supabase no lugar da senha:** vale para a conta, não só para o banco deste projeto.
- **Token da Vercel para publicar pela CLI:** acrescenta um segredo com poder sobre o projeto e as variáveis dele.
- **Backup como artefato do Actions:** em repositório público, terceiros poderiam baixar os dados pessoais, ainda que criptografados.

## Consequências
- Um comprometimento do GitHub ou de uma dependência usada na implantação passa a poder atingir o banco. O risco é reduzido, não eliminado.
- O dono precisa configurar GitHub, Vercel e Supabase uma vez e trocar os segredos quando houver suspeita.
- O ruleset passa a ter exceção para o dono em pull request, porque ninguém aprova o próprio PR.
- O repositório privado de backup guarda dados pessoais criptografados. Entra no inventário de dados quando a política de privacidade for publicada (SPEC-015).
- Se o repositório ficar privado no plano gratuito, os segredos de ambiente deixam de funcionar, e esta decisão precisa ser revista.
