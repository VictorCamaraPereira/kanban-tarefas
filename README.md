# Kanban da Cortiça — Gerenciador de Tarefas

Quadro Kanban de post-its em cortiça, feito pra organizar tarefas sem depender de ferramenta gigante. Em **Vue 3 + TypeScript**, com tarefas **fictícias** de exemplo. A conta e o quadro ficam salvos no **banco** (Vercel Blob privado), sincronizando entre aparelhos.

## O que faz

- **4 colunas**: A fazer → Fazendo → Revisão → Feito, com **arrastar e soltar** (dá pra soltar na coluna ou em cima de outro post-it pra posicionar) e setinhas ← → pra quem está no celular ou prefere clicar
- **Limite WIP**: Fazendo e Revisão têm teto de 3. Se estourar, o quadro avisa: "termina um antes de puxar outro"
- **Prioridade pela cor do post-it**: alta é rosa, média é amarelo e baixa é verde
- **Prazo com alarme visual**: tarefa atrasada ganha contorno vermelho, e a que vence hoje ganha ⏰
- **Tags clicáveis** que filtram o quadro, busca sem acento e filtro por prioridade
- **Resumo no topo**: progresso em % com barra, atrasadas, concluídas hoje e tempo médio entre criar e concluir
- **Faxina no Feito** (limpa as concluídas), excluir post-it, novo post-it com validação e restaurar os exemplos
- Ao entrar em "Feito", a tarefa ganha a data de conclusão; se voltar pra trás, o carimbo é limpo

## Visual

Quadro de cortiça: fundo texturizado, post-it colorido com alfinete 📌, rotação leve alternada, título em papel colado torto e carimbo "TAREFAS FICTÍCIAS".

## Como rodar

Pré-requisito: Node.js 20+.

```powershell
cd C:\Users\joaov\Desktop\Projetos-Victor\Kanban-Tarefas
npm.cmd install
npm.cmd run dev
```

Abra o endereço que o Vite mostrar (geralmente http://localhost:5173).
O `npm.cmd` é porque o PowerShell bloqueia o `npm.ps1`.

## Testes e build

```powershell
npm.cmd test        # 42 testes (33 do quadro + 5 do cliente da API/migração + 4 do servidor/isolamento)
npm.cmd run build   # typecheck (vue-tsc) + build de produção
```

A regra de negócio (mover e reordenar sem empatar a ordem, WIP, atraso, progresso, tags e urgência) fica separada da tela em `src/lib/kanban.ts`, coberta por `src/lib/kanban.test.ts` com Vitest.

## Estrutura

```
src/App.vue           tela (Composition API, <script setup>)
src/style.css         visual cortiça/post-it
src/lib/kanban.ts     regras + tarefas fictícias de exemplo
src/lib/kanban.test.ts
src/lib/auth.ts       cliente da API da conta + migração dos dados antigos
api/conta.js          servidor: conta/sessão/quadro no Vercel Blob privado
src/lib/auth.test.ts
```

## Conta, login e banco (Vercel Blob privado)

- **Criar conta e entrar** com nome, e-mail e senha (mínimo de 8 caracteres). A conta e o quadro ficam num **Vercel Blob privado** conectado ao projeto (mesmo padrão do mini-SIEM, do encurtador e do uptime): sincroniza entre celular e PC, e limpar o navegador não apaga nada. O token do Blob é injetado pela Vercel, sem credencial no código.
- Senha nunca em texto puro: **scrypt + salt por conta no servidor** (`api/conta.js`), com sessão de 7 dias em **cookie HttpOnly** (no banco fica só o hash do token). "Sair" invalida a sessão na hora.
- **Cada conta só vê os próprios dados**: o servidor tira o dono da sessão, nunca do corpo da requisição. Conta nova começa com os exemplos fictícios.
- **Migração sem perda**: quem já tinha conta e dados neste navegador (na época do localStorage) entra com o **mesmo e-mail**. Se o servidor ainda não tiver dados pra conta, os dados locais sobem pro banco e as chaves antigas são limpas (ver `src/lib/auth.ts`). O localStorage não guarda mais conta, sessão nem dados.
- Limitações: Blob não é banco relacional (duas gravações simultâneas da mesma conta fazem a última escrita vencer; pra escala maior, o caminho é Postgres) e não tem recuperação de senha por e-mail. Rodando local sem o token do Blob, a API usa memória temporária só pra desenvolver; na Vercel sem store conectado, responde 500 em vez de fingir que salvou. Pra conferir de fora: `GET /api/conta?acao=saude`.

## Limitações

- O arrastar usa o drag-and-drop nativo do HTML5. No toque, no celular, o arrasto é limitado — por isso existem as setinhas ← →.
- As colunas são fixas no código. Não tem subtarefa, anexo nem comentário.
