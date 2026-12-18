# Kanban da Cortiça — gerenciador de tarefas

Projeto de portfólio do Victor: quadro Kanban de post-it em cortiça, pra organizar
tarefa sem virar refém de ferramenta gigante. Vue 3 + TypeScript, tarefas
**fictícias** de exemplo, conta e quadro salvos no **banco** (Vercel Blob
privado, sincroniza entre aparelhos).

## O que faz

- **4 colunas**: A fazer → Fazendo → Revisão → Feito, com **arrastar e soltar**
  (solta na coluna ou em cima de outro post-it pra posicionar) e setinhas ← →
  pra quem tá no celular ou prefere clicar.
- **Limite WIP**: Fazendo e Revisão têm teto de 3 — estourou, o quadro avisa
  ("termina um antes de puxar outro").
- **Prioridade na cor do post-it**: alta = rosa, média = amarelo, baixa = verde.
- **Prazo com alarme visual**: atrasada ganha contorno vermelho, vence hoje ganha ⏰.
- **Tags clicáveis** que filtram o quadro, busca sem acento e filtro por prioridade.
- **Resumo no topo**: progresso % com barra, atrasadas, concluídas hoje e
  tempo médio entre criar e concluir.
- **Faxina no Feito** (limpa concluídas), excluir post-it, novo post-it com
  validação e restaurar exemplos.
- Entrar em "Feito" carimba a data de conclusão; voltar pra trás limpa o carimbo.

## Identidade visual

Quadro de cortiça de verdade: fundo de cortiça texturizada, post-it colorido com
alfinete 📌, rotação leve alternada, título em papel colado torto e carimbo
"TAREFAS FICTÍCIAS". Nada de neon futurista.

## Como rodar

Pré-requisito: Node.js 20+ (no PC do Victor já tem).

```powershell
cd C:\Users\joaov\Desktop\Projetos-Victor\Kanban-Tarefas
npm.cmd install
npm.cmd run dev
```

Abre o endereço que o Vite mostrar (geralmente http://localhost:5173).
(`npm.cmd` porque o PowerShell dele bloqueia o `npm.ps1`.)

## Testes e build

```powershell
npm.cmd test        # 42 testes (33 do quadro + 5 do cliente da API/migração + 4 do servidor/isolamento)
npm.cmd run build   # typecheck (vue-tsc) + build de produção
```

A regra de negócio (mover/reordenar sem empatar ordem, WIP, atraso, progresso,
tags, urgência) fica separada da tela em `src/lib/kanban.ts`, coberta por
`src/lib/kanban.test.ts` com Vitest.

## Estrutura

```
src/App.vue           tela (Composition API, <script setup>)
src/style.css         identidade cortiça/post-it
src/lib/kanban.ts     regras + tarefas fictícias de exemplo
src/lib/kanban.test.ts
src/lib/auth.ts       cliente da API da conta + migração dos dados antigos
api/conta.js          servidor: conta/sessão/quadro no Vercel Blob privado
src/lib/auth.test.ts
```

## Conta, login e banco (Vercel Blob privado)

- **Criar conta / entrar** com nome, e-mail e senha (mínimo 8 caracteres). A conta
  e o quadro moram num **Vercel Blob privado** conectado ao projeto (mesmo padrão
  do mini-SIEM/encurtador/uptime): sincroniza entre celular e PC, e limpar o
  navegador não apaga nada. Token do Blob é injetado pela Vercel — nenhuma
  credencial no código.
- Senha nunca em texto puro: **scrypt + salt por conta no servidor**
  (`api/conta.js`); sessão de 7 dias em **cookie HttpOnly** (no banco fica
  só o hash do token). "Sair" invalida a sessão na hora.
- **Cada conta só vê os próprios dados**: o servidor tira o dono da sessão, nunca
  do corpo da requisição. Conta nova começa com os exemplos fictícios.
- **Migração sem perda**: quem já tinha conta/dados neste navegador (era
  localStorage) entra com o **mesmo e-mail** — se o servidor ainda não tem dados
  pra conta, os dados locais sobem pro banco e as chaves antigas são limpas
  (ver `src/lib/auth.ts`). localStorage não guarda mais conta, sessão nem dado.
- Limitações honestas: Blob não é banco relacional (duas gravações simultâneas
  da mesma conta = última escrita vence; escala de verdade pede Postgres), sem
  recuperação de senha por e-mail, e rodando local sem o token do Blob a API usa
  memória temporária só pra desenvolver (na Vercel sem store conectado, responde
  500 em vez de fingir que salvou). Conferir de fora: `GET /api/conta?acao=saude`.

## Limitações honestas

- Arrastar usa o drag-and-drop nativo do HTML5 — no toque (celular) o arrasto é
  limitado; por isso as setinhas ← → existem.
- Colunas fixas no código; não tem subtarefa, anexo nem comentário.
