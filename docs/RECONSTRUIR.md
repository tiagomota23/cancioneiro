# Cancioneiro — relançar o projeto a partir da cópia de segurança

Este ficheiro é o `LEIA-ME.md` de cada cópia diária. Começar aqui.

A cópia está no OneDrive pessoal do Tiago, pasta **Aplicações › Cancioneiro cópia**, em duas partes:
- um ZIP diário, `cancioneiro-AAAA-MM-DD.zip` (código, base de dados, documentação, serviços); ficam 7 diárias e mais 4 semanais;
- a pasta `armazenamento/coro/`, espelho de todos os ficheiros do bucket `coro` (gravações, partituras, livros), atualizada
  todos os dias só com o que mudou. Os ficheiros que saem do bucket passam para `armazenamento/removidos/`.
  Desde 11 dez 2026 os ficheiros já não vão no ZIP, para não descarregar 0,5 GB do Supabase por dia; os ZIP anteriores ainda os têm. Gera-o a GitHub Action «Cópia de segurança diária» (`.github/workflows/copia-diaria.yml`,
script `tools/backup/zip.mjs`). Tem tudo o que é preciso para pôr o Cancioneiro de pé numa sessão nova do Claude Code,
mesmo que o GitHub, o Supabase e as sessões tenham desaparecido. Só não tem os valores dos segredos: esses recriam-se (secção 3).

## 1. O que está no ZIP

| Caminho | O quê |
|---|---|
| `LEIA-ME.md` | este ficheiro |
| `MANUAL.md` | manual da app: arquitetura, tabelas, funções, regras, Actions |
| `codigo/cancioneiro.bundle` | repositório git completo, com todos os ramos e todo o histórico (app, funções, SQL, Actions, ferramentas, design, testes) |
| `base-de-dados/esquema.sql` | estrutura completa: tabelas, funções, políticas, gatilhos, grants, pg_cron e o bucket `coro` |
| `base-de-dados/dados.json` | todas as tabelas com conteúdo (letras originais e editadas, coleções, grupos, utilizadores autorizados, histórico) |
| `armazenamento/objetos.json` | lista dos ficheiros do bucket nesse dia (caminho, tamanho, tipo, etag). Os ficheiros estão no espelho `armazenamento/coro/` da pasta do OneDrive, fora do ZIP |
| `externos/` | cópias das partituras que vivem em sites externos e `externos.json` com o que se conseguiu copiar |
| `canticos/` | um `.txt` legível por cântico: ficha, letra com acordes e tradução (para ler sem app) |
| `ambiente/` | `AMBIENTE.md` e `sessoes/*.md`: as sessões do Claude Code (webapp, design, testes, backup, ideas) e as suas instruções |
| `servicos/supabase.json` | configuração do Supabase sem segredos: projeto, funções com `verify_jwt`, nomes dos segredos, definições de autenticação |
| `servicos/github.json` | configuração do GitHub: repositório, Pages, workflows, ramos |
| `manifesto.json` | data, commit, contagens por tabela e sha256 de cada ficheiro |

Ficam de fora, de propósito, as tabelas transitórias ou sensíveis: `access_log`, `access_requests`, `invites`, `drive_files`,
`drive_state`, `health_log`, `job_requests` e `usage_events` (estatísticas de utilização). Ou se refazem sozinhas, ou guardam tokens ou dados pessoais transitórios.

## 2. Arranque a frio: uma sessão nova do Claude Code

1. Descarregue do OneDrive o ZIP mais recente e a pasta `armazenamento/` (o espelho dos ficheiros). Descomprima o ZIP e ponha
   `armazenamento/coro/` dentro da pasta descomprimida, ao lado de `armazenamento/objetos.json`.
2. No GitHub, crie um repositório vazio, ou use o existente se ainda existir. Abra uma sessão do Claude Code (claude.ai/code)
   com esse repositório e com a variável `SUPABASE_ACCESS_TOKEN` no ambiente: um token pessoal tirado em supabase.com →
   Account → Access Tokens.
3. Carregue para a sessão a pasta descomprimida. Se for grande demais, carregue primeiro tudo menos `armazenamento/` e
   `externos/`, e o resto quando o Claude pedir. Depois cole o texto abaixo.

```
Relança o projeto Cancioneiro a partir da cópia de segurança que carreguei (pasta cancioneiro-AAAA-MM-DD).
Lê primeiro LEIA-ME.md, MANUAL.md, servicos/*.json e ambiente/AMBIENTE.md. Faz tudo o que puderes sozinho e diz-me
exatamente o que tenho de ser eu a fazer (contas, consentimentos, segredos), um passo de cada vez.
1. Código: git clone codigo/cancioneiro.bundle; faz push de todos os ramos para o repositório desta sessão
   (git fetch cancioneiro.bundle 'refs/heads/*:refs/heads/*'). Ativa o GitHub Pages no ramo main, pasta raiz.
   Se o utilizador ou o repositório mudaram de nome, atualiza os endereços (procura "tiagomota23").
2. Supabase: se o projeto de servicos/supabase.json já não existe, pede-me para criar um novo (região eu-west-1) e atualiza
   config.js, as funções, o SQL e as Actions com o novo endereço e a nova chave pública (procura "hmfjbyiesghqhwhqgnem").
   Aplica base-de-dados/esquema.sql pela Management API (POST /v1/projects/<ref>/database/query). Se alguma instrução
   falhar por já existir, continua. Se o endereço das funções mudou, corrige os agendamentos pg_cron.
3. Dados: node tools/backup/restaurar-dados.mjs base-de-dados/dados.json > dados.sql e aplica-o. Se for grande demais,
   uma tabela de cada vez com --tabela=<nome>, pela ordem do script. Confirma que catalog_version tem a linha id=1.
   favorites só entra para utilizadores que já existam em auth.users: volta a correr essa tabela depois de as pessoas entrarem.
4. Ficheiros: cria o bucket "coro" (privado; definição em esquema.sql) e envia armazenamento/coro/** para os mesmos caminhos.
   Compara com armazenamento/objetos.json e mostra-me o que faltar.
5. Autenticação e segredos: segue a secção 3 deste ficheiro, serviço a serviço. Guia-me nos consoles da Google, da Microsoft,
   da Resend e da Groq e guarda tu os segredos no Supabase. Configura o Auth como em servicos/supabase.json (auth.*).
6. Funções: publica todas as de supabase/functions com o verify_jwt de servicos/supabase.json (conteudo leva também busca.js;
   sync-librone leva strofe.js e pagina.js; ver MANUAL.md).
7. Ligações: dá-me os links para autorizar o Drive do Coro (drive-auth), o OneDrive da cópia (onedrive-auth, com chave
   de uso único) e, se ainda existir, o destino Google da cópia antiga (drive-auth?para=copia).
8. Verifica: corre as Actions (Cópia de segurança diária, Verificação semanal, Texto dos PDF), abre a app, entra com a
   minha conta, abre um cântico com gravação e com partitura.
9. Ambiente de desenvolvimento: segue ambiente/AMBIENTE.md para recriar as sessões e as rotinas, e coloca as instruções de
   ambiente/sessoes/ em docs/sessoes/ se faltarem.
Regras: nunca ponhas letras no repositório (é público); sobe a versão da app nos três sítios quando a mudares.
```

## 3. Serviços externos e como se refazem

Os valores secretos nunca estão na cópia. Recriam-se nos consoles e guardam-se em Supabase → Edge Functions → Secrets.

| Serviço | Para quê | O que refazer | Segredos (no Supabase) |
|---|---|---|---|
| **GitHub** (`tiagomota23/cancioneiro`, público) | código, GitHub Pages (a app), Actions | repositório e ramos a partir do bundle; Pages no ramo `main`, raiz, sem domínio próprio (`servicos/github.json`) | nenhum: as Actions usam OIDC (sem segredos no repositório) |
| **Supabase** (projeto `hmfjbyiesghqhwhqgnem`, eu-west-1) | base de dados, ficheiros (bucket `coro`), login, funções, pg_cron | esquema, dados, ficheiros e funções (secção 2); Auth como em `servicos/supabase.json` | os `SUPABASE_*` são postos pelo Supabase |
| **Google Cloud: login** | entrar na app com conta Google | cliente OAuth Web, id em `servicos/supabase.json` (`auth.external_google_client_id`), redirect `https://<ref>.supabase.co/auth/v1/callback`; segredo em Auth → Providers → Google | (no Auth) |
| **Google Cloud: Drive** | ler a pasta do Coro CLU (só leitura) e o destino Google da cópia antiga | cliente OAuth Web com redirect `https://<ref>.supabase.co/functions/v1/drive-auth`; depois autorizar `…/drive-auth` com tiago.mota@gmail.com | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| **Microsoft (OneDrive)** | destino da cópia diária | registo de app (secção 4); depois `…/onedrive-auth?k=<chave>` | `MS_CLIENT_ID`, `MS_CLIENT_SECRET` |
| **Resend** | emails aos Gestores | conta e chave API; remetente de teste `onboarding@resend.dev` (só entrega ao dono da conta) | `RESEND_API_KEY` |
| **Groq** | transcrição do som (whisper-large-v3-turbo) | conta e chave API | `GROQ_API_KEY` |
| **Fontes de conteúdo** (só leitura) | cancioneiro.marriaga.com (original), Librone dei canti, Coros & Companhia, pasta do Coro CLU no Drive | nada a refazer: são lidas pelas funções `sync-*`. A lista das fontes, os jobs e as pastas do Drive do Coro (`config.roots`) estão na tabela `sources`, em `dados.json`. O conteúdo já copiado está em `dados.json` e `armazenamento/` | — |
| **Claude Code** (claude.ai/code) | as sessões que mantêm o projeto | ambiente «Cancioneiro» e sessões, como em `ambiente/AMBIENTE.md` | `SUPABASE_ACCESS_TOKEN` (variável do ambiente) |

Configuração do Auth do Supabase, em resumo: Site URL e única URL de redireccionamento `https://tiagomota23.github.io/cancioneiro/`.
Só o login Google está ligado (email, telefone e anónimo desligados). `disable_signup` = false, porque o acesso é controlado
por `allowed_emails`. `jwt_exp` 3600. O detalhe completo está em `servicos/supabase.json`.

## 4. OneDrive: registo da app da cópia (uma vez, ou quando o segredo expirar)

1. Em https://entra.microsoft.com (entrar com a conta Microsoft pessoal): Identity → Applications → App registrations →
   New registration. Nome `Cancioneiro cópia`. Supported account types: **Personal Microsoft accounts only**.
   Redirect URI: plataforma **Web**, `https://<ref>.supabase.co/functions/v1/onedrive-auth`.
2. API permissions → Add → Microsoft Graph → Delegated: `Files.ReadWrite.AppFolder`, `offline_access`, `openid`, `profile`.
3. Certificates & secrets → New client secret (validade máxima, 24 meses). Copiar o **Value**.
4. No Supabase, em Edge Functions → Secrets: `MS_CLIENT_ID` = Application (client) ID e `MS_CLIENT_SECRET` = o Value.
5. Pedir à sessão backup um link com chave de uso único, abri-lo e entrar na conta Microsoft. A cópia passa a ir para
   OneDrive › Aplicações › Cancioneiro cópia. A app só vê essa pasta.

O segredo da Microsoft expira (máximo 24 meses). Quando expirar, a Action falha com «Microsoft recusou»: repetir os passos 3 a 5.
Se a cópia ficar mais de 90 dias sem correr, a autorização caduca: repetir o passo 5.

## 5. Se só uma parte se perdeu

- **Só o GitHub:** passo 1 da secção 2. O Supabase continua a funcionar; confirme que o endereço da app é o mesmo.
- **Só os ficheiros:** passo 4.
- **Um cântico, uma letra ou uma coleção apagados por engano:** procure-os no `dados.json` de uma cópia anterior (há 7 diárias e 4 semanais).
- **Só as sessões do Claude:** `ambiente/AMBIENTE.md`.

## 6. Cópia antiga no Google Drive (retirada)

Até 30 nov 2026 havia uma cópia semanal espelhada na pasta «Cancioneiro — cópia de segurança» de uma conta Google à parte.
Foi retirada a 2 dez 2026 e a pasta ficou como estava, congelada. Pode servir de cópia histórica, mas a cópia atual é o ZIP diário.
