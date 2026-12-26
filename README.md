# PEPMH

Prontuário eletrônico e gestão de consultório odontológico.

**Módulos:** início com próximo paciente, agenda (dia/semana, conflitos, confirmação por WhatsApp), pacientes, prontuário (resumo automático, anamnese versionada, odontograma permanente/misto/decíduo com CPO-D, periograma, exame clínico extra/intraoral, evolução, plano de tratamento com orçamento e cobrança, documentos, financeiro, retornos), prescrições e laudos (receituário simples e de controle especial, atestado, declaração, carta, exames, cirurgia, laudo, modelos, checagem de alergia), financeiro, precificador, convênios, relatórios, estoque, marketing (aniversariantes, recall, campanhas), CRM, central de ideias e configurações. Inclui modo demonstração com dados fictícios.

## Pré-natal (`#/pre-natal`)
Acompanhamento da gestação para profissionais de saúde (secretária e paciente não acessam; bloqueado por RLS). Painel com gestantes ativas, alto risco, alertas e partos previstos em 30 dias; aba **Pré-natal** no prontuário com:
- Datação por DUM (Naegele) ou pelo 1º ultrassom (preferido quando informado): idade gestacional, trimestre e DPP.
- Antecedentes (G/P/A, cesáreas), tipo sanguíneo e Rh, classificação de risco com fatores de risco.
- Consultas: peso, PA, altura uterina, BCF, edema, apresentação, movimentos fetais, queixas e conduta; próxima consulta pelo calendário do MS (mensal até 28 sem, quinzenal até 36, semanal depois) e lembrete por WhatsApp.
- Ganho de peso com faixa recomendada pelo IMC pré-gestacional (IOM 2009) e gráfico.
- Checklist de exames por trimestre e de vacinas (dTpa, hepatite B, influenza, covid-19, VSR, anti-D se Rh negativo) com prazos.
- Alertas de apoio à decisão: PA ≥ 140/90 (e ≥ 160/110), BCF fora de 110–160, altura uterina fora de IG ± 3 cm, movimentos fetais reduzidos, 41/42 semanas, anti-D pendente, retorno atrasado e exames vencidos.
- Banco: tabelas `prenatal_pregnancies` e `prenatal_visits` (migração `supabase/migrations/20261204_prenatal.sql`).

## Dietas e exercícios (`#/guia`)
Guia para a equipe e para o paciente: 8 dietas (prato equilibrado, mediterrânea, MIND, DASH, low carb, cetogênica, cetogênica mediterrânea, jejum intermitente), receitas ricas em proteína, planos semanais de exercício (iniciante, intermediário e avançado) com treino de força em casa, cuidados com tirzepatida e sinais de alerta, suplementos, calculadoras (IMC, água, proteína, gasto calórico e meta) e dica do dia. A equipe envia qualquer conteúdo ao paciente pelo WhatsApp.

## Ícone do sistema
Gerado por `python scripts/make_icons.py` (requer Pillow) em `src/icons/` (SVG e PNG 32/180/192/512/maskable), com o bastão de Asclépio (símbolo da medicina). O build embute os arquivos no servidor. O mesmo símbolo aparece na tela no lugar das letras "PE" (CSS `.mark`).

## Perfis de acesso
- **Responsável** (dono da clínica): tudo, inclusive convites e página pública.
- **Profissional de saúde** (dentista, médico ou outra área): prontuário completo; médicos têm sinais vitais, CID-10 e evolução SOAP.
- **Secretária/recepção**: agenda, cadastro, plano e financeiro — sem conteúdo clínico (bloqueado no banco por RLS).
- **Paciente**: portal com consultas, teleconsulta (Google Meet), receitas, orçamentos, ficha de saúde e dados de contato.

## Aprovação de clínica nova (`#/register` e `#/aprovacao-clinicas`)
- Clínica nova se cadastra em `/#/register` (ou "Criar conta → Sou médico(a) ou dentista"). Ao terminar o registro, volta imediatamente para a tela de entrada com o aviso de que está **aguardando a aprovação do administrador master**; não entra direto.
- Tentando entrar antes da aprovação, vê a tela "Clínica aguardando aprovação" (pode sair ou tentar de novo, sem travar). Recusada vê "Cadastro não aprovado". Aprovada entra normalmente com o mesmo e-mail e senha.
- O master aprova/recusa em **Clínicas aguardando aprovação** (`#/aprovacao-clinicas`, menu lateral). Vê a tela quem está em `SUPORTE_ADMINS` no Railway ou é o responsável pela clínica da plataforma (slug `mhcuidar`); no banco, as RPCs `master_pending_clinics`/`master_set_clinic_approval` conferem de novo (`platform_admins` + responsável da clínica `mhcuidar`).
- Só clínica nova passa por aprovação: paciente (código/link) e equipe por convite seguem como estão, e clínica que já existia nasce `aprovada` na migração — ninguém ativo é travado. O banco também não libera dados nem página pública de clínica não aprovada, e ninguém se autoaprova (gatilho `trg_protect_clinic_approval`).
- Banco: migração `supabase/migrations/20261222_aprovacao_clinica_nova.sql` (aditiva, idempotente), aplicada no SQL Editor do Supabase. Sem ela, o cadastro novo já volta para a tela de entrada, mas o login ainda entra; a tela do master avisa que falta a migração.
- Teste sem criar conta real: `node scripts/test-aprovacao.mjs` (fluxo simulado do front) e `node scripts/test-aprovacao.mjs --sql` (confere as âncoras da migração).

## Agendamento online e teleconsulta
- Página pública `/#/agendar/<endereco>`: paciente novo se cadastra grátis e marca horário livre (presencial ou online).
- Teleconsulta exige aceite do termo de consentimento (Res. CFM 2.314/2022; Res. CFO-SEC-278/2025), registrado na consulta.
- Cada profissional cadastra a própria sala do Google Meet e os horários de atendimento.

## Pacientes online (`#/pacientes-online`)
- Cadastro permanente (tabela `online_patient_registry`): o paciente entra assim que marca a primeira consulta online, pela página ou pela equipe, e continua salvo mesmo se a consulta for cancelada ou excluída. Situações: em atendimento, na sala de espera, agendados, já atendidos e sem consulta ativa.
- Banco: view `online_patients` (com `security_invoker`, respeita o RLS), colunas `appointments.waiting_since` / `started_at` e RPC `online_enter_waiting` (migração `supabase/migrations/20261115_online_patients.sql`).
- Sala de espera: o paciente toca em "Estou na sala de espera" no portal (abre 30 min antes, exige termo aceito); a equipe vê a fila de hoje, atualizada a cada 30 s, e atende com um clique.

## Modo offline
- Sem internet, a equipe continua usando o sistema: cadastra pacientes, evolui, agenda, edita e exclui. Tudo fica salvo no aparelho (IndexedDB, `src/offline.js`) e entra numa fila.
- Quando a conexão volta, a fila é enviada sozinha, na ordem em que foi feita (evento `online` e nova tentativa a cada 30 s). Os ids são gerados no aparelho, então paciente novo + consulta/evolução dele chegam ligados. O nº do prontuário chega depois do envio.
- O selo no topo mostra **Offline · N na fila**, **Enviando…** ou **N com erro**; tocando nele dá para ver a fila, sincronizar agora, tentar de novo ou descartar o que o servidor recusou.
- O service worker (`src/sw.js`, servido em `/sw.js`) guarda a página, então o PEPMH abre mesmo sem conexão, desde que o aparelho já tenha sido usado online uma vez.
- Precisam de internet: login, envio/abertura de arquivos (Storage), RPCs que gravam (agendamento online, sala de espera etc.), convites e tabelas sem `id` uuid (ex.: membros da clínica).

## Arquitetura
- Front-end em JavaScript puro, sem dependências (`src/`).
- `scripts/build.py` junta tudo em um único servidor Bun (`dist/index.tsx`).
- Banco de dados e login: Supabase (Postgres + RLS por clínica). Projeto `pepmh`.
- Hospedagem: Railway (Dockerfile).
- Endereço oficial: https://mhcuidar.com.br (DNS no Cloudflare em "DNS only", apontando para o Railway). Com a variável `CANONICAL_HOST=mhcuidar.com.br` no Railway, o endereço antigo `*.up.railway.app` e o `www` redirecionam para ele. Todo push no branch `pepmh` publica sozinho no domínio.

## Variáveis de ambiente
- `SUPABASE_URL` – URL do projeto Supabase
- `SUPABASE_KEY` – chave publicável (anon/publishable)

- `TEAMVIEWER_TOKEN` – token de script do TeamViewer (só no servidor, nunca no front-end)
- `SUPORTE_ADMINS` – ID de usuário (Supabase) de quem atende o suporte
- `SUPORTE_WHATSAPP` – (opcional) número que recebe o aviso do pedido
- `TEAMVIEWER_GRUPO` – (opcional) grupo do TeamViewer onde os pedidos são criados; sem ele, usa o primeiro

## Suporte remoto (`#/ajuda` e `#/suporte-remoto`)
A equipe pede ajuda em `#/ajuda` e libera o próprio computador pelo link do TeamViewer (vale 4 h). Só quem está em `SUPORTE_ADMINS` vê a fila e atende. As máquinas da conta TeamViewer não aparecem no sistema. O botão “Baixar suporte” abre o módulo QuickSupport “Suporte MH” (`SUP_LINK` em `src/pages-suporte.js`); esses atendimentos caem na Fila de serviço do TeamViewer, não na fila do sistema. Teste do token: `bun scripts/testar-teamviewer.ts`.

## Desenvolvimento
```bash
python3 scripts/build.py
PORT=4173 bun dist/index.tsx
```

## Ginecologia, obstetrícia e emagrecimento
- Solicitação de exames com grupos de GO (rastreamento, hormônios, fertilidade, pré-natal), emagrecimento/metabolismo e imagem, com pacotes prontos (pré-natal por trimestre, rotina ginecológica, SOP, climatério, infertilidade, DIU, ISTs, emagrecimento, GLP-1, pós-bariátrica).
- Tipos novos: **Pedido de exames de imagem**, **Receita de manipulado** e **Pedido de medicação (aplicação)** (migração `20261107_doc_types_go.sql`; sem ela, gravam como exames/receituário).
- Receituário com listas por área; agonistas de GLP-1 e antimicrobianos marcam "duas vias" sozinhos; lista C1 marca controle especial.

## Assinatura no computador (VIDaaS Connect)
Ao salvar com **Salvar, gerar PDF e assinar** no computador, o PDF é baixado (o Chrome abre direto no Acrobat se configurado), a médica assina com o certificado do VIDaaS Connect e o PEPMH vigia a pasta escolhida (File System Access API, Chrome/Edge) e envia o PDF assinado sozinho. Também aceita arrastar o arquivo. No celular continua o fluxo pelo app VIDaaS.

## Protocolo de obesidade (receituário)
Em **Prescrições → Modelo** (médicos) aparecem os protocolos da clínica: receita do protocolo de obesidade (Pantogar, Buscopan Composto, Lactulona, Ondif 8 mg), suplementos e dieta (dieta hiperproteica de 900 kcal, whey, creatina + Peptstrong, ômega 3) e os dois juntos. A ficha do paciente em Emagrecimento tem atalhos que abrem a receita já preenchida (`#/prescrever?p=<id>&proto=obesidade|suplementos|completo`).

## Mala direta para pacientes ausentes
Marketing → **Pacientes ausentes · mala direta**: escolhe o período sem consulta, edita a mensagem ({nome} vira o primeiro nome), seleciona todos de uma vez e o sistema abre um envio por paciente, com o nome de cada um, o WhatsApp e o e-mail da clínica. Sem celular, vai por e-mail.

## Precificador
Cada procedimento tem botão **Excluir** (na tabela e na edição). Planos que já usaram o procedimento mantêm a descrição e o valor.

## Cadastro obrigatório para liberar a agenda
Todo paciente com conta precisa ter **nome completo, CPF, data de nascimento, e-mail e senha** para marcar consulta (página pública, portal e pedidos de consulta). Quem estiver com a ficha incompleta vê o formulário "Complete seu cadastro" no lugar da agenda; nome, CPF e nascimento só podem ser preenchidos pelo paciente quando estão vazios. O banco também barra o agendamento (migração `20261110_cadastro_obrigatorio_agenda.sql`).

## Senha do paciente pelo responsável
Em **Editar paciente** (e em "Acesso do paciente"), o responsável (master) pode **criar o acesso** de quem ainda não tem conta ou **alterar a senha** de quem já tem. Pode digitar a senha ou deixar em branco para gerar uma provisória — nesse caso o paciente cria uma senha dele no primeiro acesso. A tela já monta a mensagem para enviar pelo WhatsApp ou por e-mail. Usa a função `reset-link` (`mode: create | password`).

## Receita com medicamento livre
Em **Prescrições e laudos → Receita** (e também em manipulado e medicação), o médico escolhe da lista ou escreve qualquer medicamento: nome comercial, princípio ativo ou fórmula, com via de uso, composição da fórmula (um ativo por linha), quantidade e posologia. A checagem de alergia vale para o que for digitado.

## Assinado substitui o não assinado
Quando o PDF assinado de um documento chega (pasta vigiada, arrastar, celular ou "Anexar documento assinado"), o PEPMH:
- confere que o PDF é **daquele documento** pelo código de verificação impresso no rodapé (PDF de outro documento ou de outro paciente é recusado);
- lê a **data e a hora gravadas na assinatura** (signingTime do certificado) e recusa assinatura anterior à emissão ou no futuro (folga de 15 min); a hora fica no prontuário e na verificação pública;
- mantém as conferências de antes (ICP-Brasil, nome de quem emitiu, arquivo não alterado depois de assinado);
- tira do prontuário as cópias idênticas que ficaram sem assinatura (mesmo paciente, tipo, profissional e conteúdo) — vão para "Documentos excluídos" com o motivo;
- em "Anexar documento assinado", se o PDF é de um documento que já está aguardando assinatura, a assinatura entra nele em vez de criar outro;
- na pasta vigiada do computador, apaga o PDF original sem assinatura do mesmo documento (precisa da permissão de leitura e escrita na pasta).
Banco: migração `20261111_assinado_substitui_nao_assinado.sql` (colunas `sig_time`/`sig_signer`, conferência de data no banco e gatilho que exclui as cópias sem assinatura). Sem ela, o sistema faz o mesmo pela tela.

## Cadastro do paciente novo (nov/2026)
No cadastro online (link de cadastro e agendamento) são obrigatórios: **nome completo, data de nascimento, celular com WhatsApp, e-mail, CPF e "Qual tipo de consulta?"** (Ginecologia, Pré-natal, Emagrecimento, Retorno ou Outro — lista em `CONSULT_TYPES`, `src/core.js`). O tipo aparece no cabeçalho do prontuário e pode ser trocado em Editar paciente. O celular com WhatsApp também passou a ser exigido para liberar a agenda. Banco: migração `20261111_cadastro_tipo_consulta_whatsapp.sql` (coluna `consult_type`, exigência do celular e cópia do tipo para a ficha).

## Exames pós-consulta
No prontuário, aba **Exames pós-consulta**: o médico/dentista anexa PDFs ou imagens (resultados, laudos, orientações) com título, data e recado. O paciente vê na área dele, em **Exames pós-consulta** (menu e atalho no início), de qualquer lugar, e recebe um e-mail avisando (um aviso por envio, mesmo com vários arquivos). A equipe vê se o paciente já abriu e pode excluir arquivo errado. A recepção não tem acesso. Migração `20261112_exames_pos_consulta.sql` (tabela `post_consult_exams` e bucket privado `post-consult`).

## Comprovantes de pagamento (paciente e equipe)
O paciente anexa pelo portal (Tratamentos e pagamentos, Minhas consultas). A equipe (master, profissionais e recepção) também anexa: botão **Anexar comprovante** no Financeiro (escolhe o paciente) e na aba Financeiro do prontuário. Dá para ligar a uma consulta online (1ª/2ª parte) ou a um lançamento em aberto e já dar baixa na hora. O paciente vê todos no portal, marcados como "anexado pela clínica" quando for o caso. Migração `20261112_comprovante_pela_clinica.sql` (coluna `sent_by` e permissão da equipe na pasta `payment-receipts`).

## Protocolo de exames pré-operatórios
Em **Prescrições → Solicitação de exames**, o botão **+ Pré-operatório** marca o protocolo da clínica: hemograma completo, coagulograma completo, glicemia de jejum, TGO (AST), TGP (ALT), ureia, creatinina, sódio, potássio, sumário de urina (urina tipo 1/EAS), radiografia de tórax em PA e perfil e eletrocardiograma. Se a indicação clínica estiver vazia, ela é preenchida com "Avaliação pré-operatória".

## Entrar com Face ID (biometria do aparelho)
Atalho **opcional** de entrada: a senha continua valendo e as regras de cadastro obrigatório não mudam.
- **Ativar:** em **Meus dados** (paciente) ou **Configurações** (equipe) → "Ativar Face ID neste aparelho". Precisa estar logado com senha. Conta com senha provisória não ativa, e paciente com cadastro obrigatório incompleto (nome, CPF, nascimento, e-mail, celular com WhatsApp) também não.
- **Entrar:** na tela de entrada, "Entrar com Face ID ou digital". Funciona com Face ID/Touch ID (iPhone, iPad, Mac), digital ou rosto (Android) e Windows Hello. Conta bloqueada por senha errada continua bloqueada.
- **Responsável (master):** em **Editar paciente** → "Face ID do paciente" e na **Equipe** (botão "Face ID") vê os aparelhos de qualquer pessoa da clínica e remove um ou todos. A senha não muda.
- **Privacidade (LGPD):** usa passkeys (WebAuthn). O rosto/digital nunca sai do aparelho; o banco guarda só a chave pública (`user_passkeys`).
- Banco: migração `20261130_face_id_passkeys.sql`. Servidor: função `supabase/functions/passkey` (sem verificação de JWT no gateway; ela confere a sessão por conta própria). As chaves ficam presas ao domínio `mhcuidar.com.br`.

## Auditoria clínica de acesso e uso (26/12/2026)
Tela **Auditoria e Uso** (`#/auditoria`), só do administrador master (menu ao lado de "Clínicas aguardando aprovação"), com filtro Hoje/7/30 dias: equipe ativa, entradas e falhas, prontuários abertos (quem + ID interno do paciente, **sem nome**), pacientes criados/editados/excluídos, consultas marcadas/canceladas por clínica, medicações mais buscadas e sem resultado, cadastros de clínica recentes, aprovados que nunca entraram e eventos por tipo.
- Só metadado (quem, quando, qual registro pelo ID): nunca nome/CPF/telefone/e-mail de paciente, diagnóstico, texto clínico, conteúdo de receita, motivo de consulta, senha ou token. IP só como hash. Paciente não gera evento de uso (login dele conta sem e-mail nem ID).
- Cadastro de clínica, paciente, consulta e documento/receita entram por gatilho no banco (não forjáveis pela tela); login, prontuário aberto, busca de medicações, agenda e telas da equipe pela função `auditoria_registrar`, com o papel resolvido no banco. Falha de registro nunca quebra login, agenda, prontuário ou prescrição.
- Leitura só do master de plataforma (`auditoria_resumo`): a tabela `eventos_auditoria` fica com RLS e sem política de leitura — nenhuma clínica vê log de outra, e nesta versão nem a própria clínica vê.
- Retenção: auditoria de prontuário fica guardada, **sem limpeza automática**; o prazo de guarda é decisão pendente.
- Banco: migração aditiva `supabase/migrations/20261226_auditoria_clinica.sql` (projeto pepmh, SQL Editor). Sem ela, o sistema funciona igual, a tela avisa que falta aplicar e nenhum evento é gravado.
- Testes: `node scripts/test-auditoria.mjs` (25 ok) e `node scripts/test-auditoria-pg.mjs` (Postgres descartável via PGlite, 84 ok nos cenários sem tabela e com tabela parcial antiga).
