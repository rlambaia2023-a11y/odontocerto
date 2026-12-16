# OdontoCerto — instruções para o Claude Code

Mini aplicativo em formato de ebook com os 77 PDFs de odontologia do Harrison, classificados por matéria. Dono: Harrison Costa. Comunicação e interface sempre em português (pt-BR).

## Stack e onde fica cada coisa

- Node sem dependências: `server.mjs`, catálogo em `catalog.json`, frontend em `public/`, scripts de upload em `scripts/`.
- No ar na Railway: odontocerto-production.up.railway.app. O repositório tem só código e catálogo; os PDFs ficam fora dele.
- Comando: `npm start`. Sem comando de teste; confira o README.

## Regras que não mudam

- **IA do produto é só Gemini** (Google), nunca OpenAI. Nunca cole chave, senha ou token no código ou no chat; credencial só em variável de ambiente ou no cofre seguro.
- Comunicação e interface sempre em português (pt-BR), tom natural, sem emojis decorativos.
- Nada de nova exposição pública (link, túnel, funnel), gasto ou serviço pago sem aprovação do Harrison.
- Os 77 PDFs estão públicos sem senha por escolha explícita do Harrison em 31/10/2026; não mudar isso sem ele pedir, nem expor nada além disso.
## Como trabalhar gastando pouco crédito

- Uma tarefa por sessão, descrita em uma frase. Terminou, encerre a sessão; assunto novo, sessão nova.
- Antes de executar mudança grande, apresente o plano curto e espere aprovação.
- Leia só os arquivos da tarefa. Não varra o repositório inteiro para se localizar; se não souber onde algo fica, pergunte ou use busca pontual por nome.
- Não releia arquivo que já está no contexto da sessão.
- Implemente e teste na mesma tarefa, com o comando indicado acima quando houver.
- Commit pequeno e descritivo ao fim de cada tarefa aprovada, em português.
- Se algo falhar duas vezes do mesmo jeito, pare e relate o erro em vez de insistir em tentativas caras.

## Estado em 16/12/2026

- Catálogo com 77 livros classificados por matéria.
