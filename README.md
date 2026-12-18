# Kanban da Cortiça — gerenciador de tarefas

Projeto de portfólio do Victor: quadro Kanban de post-it em cortiça, pra organizar
tarefa sem virar refém de ferramenta gigante. Vue 3 + TypeScript, tarefas
**fictícias** de exemplo, tudo salvo só no navegador (localStorage).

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
npm.cmd test        # 37 testes (30 do quadro + 7 de conta/login/isolamento)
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
src/lib/auth.ts       conta/login local (PBKDF2 + salt, sessão, isolamento)
src/lib/auth.test.ts
```

## Limitações honestas

- Conta + login **locais** (sem backend): senha só com hash PBKDF2-HMAC-SHA256
  (120 mil iterações) + salt por conta, sessão de 7 dias com token guardado em
  hash. Cada conta tem o **próprio quadro isolado** no localStorage
  (`kanban-cortica:u:<id>:tarefas`); o quadro antigo (pré-login) migra só pra
  primeira conta criada. Sem compartilhar quadro entre contas.
- Limitação honesta: é navegador só — quem tem acesso físico ao aparelho/devtools
  vê o localStorage. Protege o uso normal (contas separadas), não é cofre.
- Arrastar usa o drag-and-drop nativo do HTML5 — no toque (celular) o arrasto é
  limitado; por isso as setinhas ← → existem.
- Colunas fixas no código; não tem subtarefa, anexo nem comentário.
