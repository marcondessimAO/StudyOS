# Relatório · Execução autônoma da Fase 2 · API (T08–T13)

Data: 2026-11-29 · Branch: `feat/fase-2-api`, criado a partir de `claude/fase-0-1-autonomous-3f019e` (PR #1, ainda
não mergeado) · Nada foi enviado com `git push`.

## 1. Status das tarefas

| Tarefa | Status | Commit | Resumo |
|---|---|---|---|
| Preparação | ✅ | — | `npm ci`, check e build verdes; CI do PR #1 passou no GitHub (Node 22); banco local migrado e com seed |
| T08 · Autenticação | ✅ | `60a67b7` | Cookie HMAC (Web Crypto), login/logout, rate limit, middleware, Origin, infra de testes de integração |
| T09 · Matérias | ✅ | `5c33fa6` | CRUD com zod, 409/404, DELETE em cascata com recálculo |
| T10 · Finalizar sessão | ✅ | `cfc0930` | `POST /api/sessions` com reward completo numa transação; coluna `bonusXp` |
| T11 · Histórico | ✅ | `60e455d` | Listagem por cursor com filtros; PATCH recalcula XP mantendo bônus; DELETE com recálculo |
| T12 · Estatísticas | ✅ | `b7a3145` | `GET /api/stats` com tudo do dashboard; SQL agregado no fuso; 22 ms |
| T13 · Missões e health | ✅ | `0f9146f` | Coleta atômica (409 na corrida), `GET /api/health` |

Critérios de pronto do plano:
- **T08:** sem cookie, página → `307 /login?next=…` e `/api/*` → `401` (exceto login e health). Conferido com `next start`.
- **T09:** CRUD completo com validação e 23 testes de API.
- **T10:** o `reward` sai completo numa transação, e o teste reproduz o exemplo exato do doc 04.
- **T11:** editar e excluir recalculam o perfil (testado).
- **T12:** responde no formato do doc em **22,1 ms**, contra a meta de 300 ms.
- **T13:** coletar duas vezes devolve `409` e o XP entra uma vez, inclusive com 3 coletas simultâneas.

## 2. Check, build e cobertura

```
npm run check:all   (= check + test:int)
  lint        eslint . --max-warnings 0       → 0 problemas
  typecheck   next typegen && tsc --noEmit     → ok
  test        vitest run                       → 14 arquivos · 276 testes passando (sem banco)
  test:int    prepare-test-db + vitest (int)   → 11 arquivos · 108 testes passando (Postgres studyos_test)

npm run build → ok. Rotas: /api/health, /api/login, /api/logout, /api/quests, /api/quests/[code]/claim,
/api/sessions, /api/sessions/[id], /api/stats, /api/subjects, /api/subjects/[id], /login; Middleware 34,6 kB.
```

Cobertura unitária de `src/lib`, sem os serviços (`npm run test:coverage`):

```
All files        | Stmts 99.35 | Branch 97.26 | Funcs 98.87 | Lines 99.35
 access.ts 100 · auth.ts 100 (ramos 92.9) · gamification.ts 100 (ramos 97.0) · http.ts 97.6
 profile.ts 100 · quests.ts 100 · rate-limit.ts 100 · sessions.ts 100 · stats.ts 100 · time.ts 100
 validation.ts 95.4 (o refine "ao menos um campo" só roda nos testes de integração)
```

Cobertura de integração (`npm run test:int:coverage`, rotas + `src/lib` contra o banco):

```
All files 90.56 · src/lib/services 98.98 (quests 100, sessions 100, stats 100, subjects 89.2)
Rotas de matérias 100. O que falta são caminhos de erro raros (ex.: rethrow de erro desconhecido do Prisma).
```

## 3. Rotas implementadas

| Método | Caminho | Login | Status possíveis | Doc 04 |
|---|---|---|---|---|
| POST | `/api/login` | não | 204, 400, 401, 403, 429, 500 | ✅ (403 e 500 no doc 08) |
| POST | `/api/logout` | sim | 204, 401, 403 | ✅ |
| GET | `/api/subjects` | sim | 200, 401 | ✅ |
| POST | `/api/subjects` | sim | 201, 400, 401, 403, 409 | ✅ |
| PATCH | `/api/subjects/:id` | sim | 200, 400, 401, 403, 404, 409 | ✅ (200 e 400 documentados) |
| DELETE | `/api/subjects/:id` | sim | 204, 400, 401, 403, 404 | ✅ |
| POST | `/api/sessions` | sim | 201, 400, 401, 403, 404 | ✅ (exemplo corrigido, ver seção 5) |
| GET | `/api/sessions` | sim | 200, 400, 401 | ✅ (formato dos itens documentado) |
| PATCH | `/api/sessions/:id` | sim | 200, 400, 401, 403, 404 | ✅ |
| DELETE | `/api/sessions/:id` | sim | 204, 400, 401, 403, 404 | ✅ |
| GET | `/api/stats` | sim | 200, 401 | ✅ (campos novos documentados) |
| GET | `/api/quests` | sim | 200, 401 | ✅ |
| POST | `/api/quests/:code/claim` | sim | 201, 400, 401, 403, 404, 409 | ✅ |
| GET | `/api/health` | não | 200, 503 | ✅ |

Erros inesperados viram `500 { error: { code: "server_error", message: "Erro interno." } }`, e o detalhe vai só para o log.

## 4. Tempo de `/api/stats`

Medido com o seed (4 matérias, 110 sessões, 8 conquistas), `next start` e Postgres 16 local, em 5 chamadas depois de uma de aquecimento:
21,3 · 22,9 · 37,5 · 14,6 · 14,1 ms → **média de 22,1 ms** (meta: < 300 ms).

## 5. Decisões tomadas sozinho e docs corrigidos

**Processo**
- **Branch:** como o PR #1 não estava mergeado, a `main` não tem o código das fases 0 e 1. Por isso criei `feat/fase-2-api` empilhado sobre o branch do PR #1, em vez de partir da `main`.
- **TDD:** todos os testes foram escritos antes da implementação. Em T08, T11, T13 e nas partes puras de T10 e T12 eu os vi falhar antes de implementar. Em T09 e nos testes de integração de T10 e T12, os testes e o código foram escritos em sequência e o primeiro run já passou, ou seja, não vi o vermelho.
- **Dependências novas:** nenhuma. `process.loadEnvFile` (do Node) substitui o dotenv nos scripts de teste.

**Auth (T08), registrado no doc 08**
- Login e logout também exigem `Origin` válido, contra login CSRF. Clientes como curl precisam mandar o header.
- Os handlers conferem o cookie de novo, além do middleware (defesa em profundidade).
- O cookie sempre leva `Secure`, como manda o doc 04. Chrome e Firefox aceitam em `http://localhost`; o Safari não.

**Testes**
- O `test:int` recusa qualquer banco cujo nome não termine em `_test`, porque os testes fazem TRUNCATE.
- O CI ganhou um service `postgres:16-alpine` e roda `test:int`.

**Schema (T10), registrado no doc 03**
- Nova coluna `StudySession.bonusXp`, com `xp = base + bonusXp`, e índice em `endedAt`, na migração `0002_session_bonus_xp`.
- A migração faz backfill exato das sessões antigas (`xp − round(min × mult)`). Sem essa coluna não daria para "manter os bônus" ao trocar a nota.

**Regras de sessão, registradas nos docs 04 e 05**
- Sessão de dia anterior ao `lastStudyDay` dispara `recomputeProfile` na mesma transação.
- `isFirstOfDay` considera qualquer sessão já gravada no dia.
- `questsCompleted` só vale para sessões de hoje. `subjectWeek` usa a semana do `endedAt`.
- `streakBefore` e `stats.profile.streak` usam o **streak exibido** (`displayStreak`): 0 se `lastStudyDay` for anterior a ontem, sem gravar nada.
- O PATCH de sessão também recalcula o perfil quando muda a matéria.

**Histórico (T11)**
- `from` é inclusivo e `to` exclusivo, ambos sobre `startedAt`.
- `from >= to` ou um cursor de sessão inexistente → `400`.
- Os itens trazem `subject { id, name, color }`.

**Estatísticas (T12)**
- O heatmap cobre 12 semanas completas: da segunda-feira de 11 semanas antes até hoje.
- `bestHours` usa a hora local de início, não atravessa a meia-noite e, em empate, fica com a faixa mais cedo.
- As notas médias (geral e por matéria) são dos últimos 30 dias; `bySubject.minutes` é da semana.
- O catálogo de conquistas ganhou `goal { metric, target }`, usado tanto no desbloqueio quanto em `achievementProgress`, para não duplicar limites.

**Health (T13):** em `503`, a resposta é `{ "ok": false }`.

**Docs corrigidos**
- Doc 04, exemplo de `POST /api/sessions`: 63 min com nota 4 também completa `quality_session` pela regra do doc 05. Então `questsCompleted` passa a ser `["study_30", "quality_session"]`.
- Doc 04, exemplo de `/api/stats`: `xpToNext` de 1250 XP é 250, não 350.
- Doc 04 ganhou o formato completo de `/api/stats`, dos itens de `/api/sessions`, os status de PATCH e DELETE e o comportamento detalhado de `POST /api/sessions`.
- Doc 03 ganhou `bonusXp` e o índice; doc 05, o streak exibido e o progresso das conquistas; doc 07, `DATABASE_URL_TEST`, `check:all` e o health; doc 08, a auth e o Origin como foram implementados.

## 6. Pendências e o que fazer ao acordar

1. **PRs:** abra um PR de `feat/fase-2-api`. Se o PR #1 ainda estiver aberto, use como base `claude/fase-0-1-autonomous-3f019e`; se já tiver sido mergeado, use `main` (rebase se o merge foi squash).
2. **CI da fase 2:** é a primeira vez que o CI roda `test:int` com o service Postgres no GitHub, então vale conferir.
3. **Senha local:** o `.env` local ainda tem os valores de exemplo (`APP_PASSWORD=troque-esta-senha`). Troque, e gere o `AUTH_SECRET` com `openssl rand -hex 32`.
4. **Concorrência no `POST /api/sessions`:** a transação usa o isolamento padrão (Read Committed) e grava o XP do perfil como valor absoluto. Duas sessões finalizadas ao mesmo tempo poderiam perder um incremento do cache. É improvável em uso pessoal, e qualquer edição, exclusão ou o próximo recálculo corrige. Sugestão: `SELECT ... FOR UPDATE` no Profile ou isolamento `Serializable`.
5. **Container de dev:** o `fase-0-1-autonomous-3f019e-db-1` continua rodando. Para parar: `docker compose -f docker-compose.dev.yml down`.

## 7. Teste à mão (curl, Git Bash)

Com `npm run dev` (ou `npm run build && npm start`) rodando em `http://localhost:3000`, troque `SUA_SENHA` pelo `APP_PASSWORD` do `.env`.
O header `Origin` é obrigatório nas rotas que alteram dados.

```bash
B=http://localhost:3000; O="Origin: $B"; J="content-type: application/json"

# 1. Login (guarda o cookie em ./jar)
curl -i -c jar -X POST -H "$O" -H "$J" -d '{"password":"SUA_SENHA"}' $B/api/login

# 2. Criar matéria
curl -b jar -X POST -H "$O" -H "$J" -d '{"name":"Teste curl","color":"#22c55e","weeklyGoal":120}' $B/api/subjects

# 3. Finalizar sessão de 35 min que terminou há 1 min (troque 25 pelo id da matéria criada)
END=$(date -u -d '-1 min' +%Y-%m-%dT%H:%M:%S.000Z); START=$(date -u -d '-36 min' +%Y-%m-%dT%H:%M:%S.000Z)
curl -b jar -X POST -H "$O" -H "$J" \
  -d "{\"subjectId\":25,\"topic\":\"Teste\",\"kind\":\"pratica\",\"startedAt\":\"$START\",\"endedAt\":\"$END\",\"pausedSeconds\":0,\"rating\":4,\"summary\":\"ok\"}" \
  $B/api/sessions

# 4. Estatísticas e missões
curl -b jar $B/api/stats
curl -b jar $B/api/quests

# 5. Coletar missão (a segunda vez devolve 409)
curl -b jar -X POST -H "$O" $B/api/quests/study_30/claim
curl -b jar -X POST -H "$O" $B/api/quests/study_30/claim

# 6. Histórico, health e logout
curl -b jar "$B/api/sessions?limit=5"
curl $B/api/health
curl -i -b jar -X POST -H "$O" $B/api/logout
```

Resultado real desse fluxo, rodado contra `next start` com o seed:
- login → `204`.
- Sessão → `reward` com `first_of_day` e um `lucky_double` sorteado, `streak` 7 → 8 e `questsCompleted: ["study_30","quality_session"]`.
- Coletar → `201`; coletar de novo → `409`.
- Health → `{"ok":true}`.

Depois do teste, a matéria foi excluída e o seed rodou de novo.

## 8. Sugestões para a Fase 3 (telas)

- **Carga inicial sem HTTP:** Server Components podem chamar os serviços direto (`getStats(prisma)`, `getQuests(prisma)`), sem `fetch` para a própria API. O middleware já protege as páginas. Os componentes cliente chamam a API só nas ações (coletar, salvar, editar).
- **Cabeçalho (T15):** `stats.profile.levelProgress` alimenta a SegBar de 20 blocos (`fraction × 20`) e `level` dá o `LV.NN`. Depois de coletar, salvar ou editar, chamar `router.refresh()` atualiza nível e streak.
- **StreakCard:** os 7 quadrados da semana saem de `heatmap` filtrado entre `week.start` e hoje. "RECORDE 12 · FALTAM 4" sai de `bestStreak − streak`.
- **Dashboard (T20):**
  - O protótipo mostra "renovam em 02:12:40", que dá para calcular no cliente a partir de `quests.resetsAt`.
  - "melhor horário 19h–22h" vem de `bestHours`; "bônus da primeira do dia pego" pode usar `today.sessions > 0`.
- **Recompensa (T19):** `reward.bonuses` já vem na ordem do recibo, e `questsCompleted` vira o aviso "missão pronta para coletar".
- **Fim da sessão (T18):** a prévia de XP pode usar `baseXp` (sem bônus aleatório), mais `FIRST_OF_DAY_XP` se ainda não houver sessão hoje.
- **Login (T15):** o `fetch` do navegador já manda o header `Origin` em POST do mesmo site, então não precisa de nada extra.
- **Antes do deploy (T22):** resolver o item 4 das pendências (lock do Profile) e trocar `package.json#prisma` por `prisma.config.ts`, porque o Prisma 7 vai exigir.
