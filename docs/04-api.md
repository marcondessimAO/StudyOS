# 04 · Contrato da API

Todas as rotas ficam em `/api`, usam JSON (`Content-Type: application/json`) e exigem o cookie de sessão,
exceto `POST /api/login`. Erros seguem o formato `{ "error": { "code": "...", "message": "..." } }`.

| Status | Uso |
|---|---|
| 200 / 201 / 204 | Sucesso |
| 400 | Entrada inválida (`code: "invalid_input"`) |
| 401 | Sem sessão ou cookie inválido |
| 404 | Recurso inexistente |
| 409 | Conflito (ex.: nome de matéria repetido) |
| 429 | Muitas tentativas de login |

## Autenticação

### `POST /api/login`
```json
{ "password": "..." }
```
`204` e `Set-Cookie: studyos_auth=...; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=2592000`.
`401` se a senha estiver errada. Limite: 5 tentativas por minuto por IP (`429`).

### `POST /api/logout`
`204` e cookie expirado.

## Matérias

### `GET /api/subjects`
```json
[{ "id": 1, "name": "Backend", "color": "#8b5cf6", "weeklyGoal": 360 }]
```

### `POST /api/subjects`
```json
{ "name": "Backend", "color": "#8b5cf6", "weeklyGoal": 360 }
```
`201` com a matéria criada. `409` se o nome já existir. `name`: 1 a 60 caracteres (espaços nas pontas são removidos). `color`: `#RRGGBB` (padrão `#8b5cf6`). `weeklyGoal`: inteiro de 0 a 10080 (padrão 0 = sem meta).

### `PATCH /api/subjects/:id` · `DELETE /api/subjects/:id`
Atualiza campos parciais / exclui a matéria **e suas sessões** (o front confirma). Excluir recalcula o `Profile`.
`PATCH` → `200` com a matéria atualizada (`400` se nenhum campo vier, `409` se o novo nome já existir).
`DELETE` → `204`. Ambos: `404` se a matéria não existir, `400` se o id não for inteiro positivo.

## Sessões

### `POST /api/sessions` (finalizar sessão)
```json
{
  "subjectId": 1,
  "topic": "Índices no PostgreSQL",
  "kind": "pratica",
  "startedAt": "2026-11-23T13:00:00.000Z",
  "endedAt": "2026-11-23T14:05:00.000Z",
  "pausedSeconds": 120,
  "rating": 4,
  "summary": "Entendi quando usar índice composto."
}
```
Validações: `endedAt` > `startedAt`; `endedAt` não pode estar no futuro (tolerância de 2 min); duração líquida entre 1 min e 12 h;
`rating` de 1 a 5; `kind` ∈ `estudo|leitura|pratica|revisao|projeto`; `topic` até 120 caracteres; `summary` até 500.

Resposta `201`:
```json
{
  "session": { "id": 42, "minutes": 63, "xp": 96 },
  "reward": {
    "xpBefore": 980,
    "xpGained": 96,
    "base": { "minutes": 63, "multiplier": 1.2, "xp": 76 },
    "bonuses": [{ "code": "first_of_day", "xp": 20 }],
    "xpTotal": 1076,
    "levelBefore": 4,
    "level": 5,
    "levelUp": true,
    "streak": 8,
    "streakIncreased": true,
    "streakBefore": 7,
    "newAchievements": ["streak_7"],
    "subjectWeek": { "minutesBefore": 250, "minutes": 313, "goal": 360 },
    "questsCompleted": ["study_30", "quality_session"]
  }
}
```
Os campos `*Before` existem para a tela de recompensa animar do valor antigo para o novo.
Cálculo do exemplo: `round(63 × 1.2) = 76` + 20 (primeira do dia) = 96; 980 → 1076 cruza 1000, logo nível 4 → 5.
Os 63 min com nota 4 completam "Estudar 30 min" **e** "Sessão de qualidade" (25 min, nota 4+). Regras em [05-gamificacao](05-gamificacao.md).

Detalhes do comportamento:
- Tudo acontece numa transação: grava a sessão (com `xp` e `bonusXp`), atualiza o `Profile`, grava as conquistas novas.
- `kind` padrão `estudo`; `topic` e `summary` padrão `""` (espaços nas pontas são removidos); `pausedSeconds` padrão 0, máximo 604800.
  Campos extras (como `minutes` ou `xp`) são ignorados: a duração é sempre calculada no servidor.
- Primeira do dia = não existe nenhuma outra sessão no mesmo dia (dia de `endedAt` no fuso `APP_TZ`), mesmo de menos de 10 min.
- Sessão de um dia **anterior** ao `lastStudyDay` (lançada depois): o `Profile` é recalculado do zero em vez do cálculo incremental.
- `streakBefore` é o streak exibido antes da sessão (0 se o último dia de estudo é anterior a ontem, ver doc 05).
- `subjectWeek`: minutos da matéria na semana (segunda a domingo) que contém o `endedAt` da sessão.
- `questsCompleted`: missões que passaram de `in_progress` para `claimable` com esta sessão. Só vale para sessões de hoje (missões de outros dias já expiraram).
- `404` se `subjectId` não existir. `400` para qualquer validação acima.

### `GET /api/sessions`
Query: `from`, `to` (ISO), `subjectId`, `limit` (padrão 30, máx. 100), `cursor` (id da última sessão da página anterior).
Resposta: `{ "items": [...], "nextCursor": 17 | null }`, ordenado por `startedAt` decrescente (empate pelo `id`).
```json
{
  "items": [{
    "id": 42, "subjectId": 1, "subject": { "id": 1, "name": "Backend", "color": "#8b5cf6" },
    "topic": "Índices no PostgreSQL", "kind": "pratica",
    "startedAt": "2026-11-23T13:00:00.000Z", "endedAt": "2026-11-23T14:05:00.000Z",
    "minutes": 63, "rating": 4, "summary": "Entendi quando usar índice composto.", "xp": 96
  }],
  "nextCursor": null
}
```
- `from`/`to` filtram `startedAt`: `from` inclusivo, `to` exclusivo; `from` precisa ser antes de `to`.
- `nextCursor` é `null` quando não há mais páginas. Cursor de sessão inexistente → `400`.

### `PATCH /api/sessions/:id` · `DELETE /api/sessions/:id`
Edita `topic`, `kind`, `rating`, `summary`, `subjectId` / exclui. Alterar `rating` ou excluir dispara o
**recálculo do Profile** ([ADR-0004](adr/0004-estado-derivado.md)). O `xp` da sessão é recalculado, mantendo
os bônus já concedidos: `xp = round(minutos × multiplicador da nova nota) + bonusXp` (coluna gravada na sessão, doc 03).
Mover a sessão de matéria (`subjectId`) também recalcula o Profile. Horários e duração não são editáveis.
`PATCH` → `200` com a sessão no formato de `GET /api/sessions` (`400` sem nenhum campo; `404` se a sessão ou a nova
matéria não existir). `DELETE` → `204` (`404` se não existir). Conquistas já desbloqueadas não são revogadas e o XP
de missões coletadas permanece.

## Estatísticas

### `GET /api/stats`
Tudo que o dashboard (`Main.dc.html`) mostra, numa chamada:
```json
{
  "day": "2026-11-23",
  "profile": {
    "xp": 1250, "level": 5, "xpToNext": 250,
    "levelProgress": { "current": 250, "needed": 500, "fraction": 0.5 },
    "streak": 8, "bestStreak": 12, "lastStudyDay": "2026-11-23"
  },
  "today": { "minutes": 95, "sessions": 2, "xp": 164 },
  "week":  { "start": "2026-11-23", "minutes": 610, "goalMinutes": 1200 },
  "month": { "minutes": 2400 },
  "avgRating": 3.9,
  "bestHours": { "startHour": 19, "endHour": 22, "minutes": 840 },
  "heatmapRange": { "from": "2026-09-07", "to": "2026-11-23" },
  "heatmap": [{ "day": "2026-11-23", "minutes": 95, "sessions": 2 }],
  "bySubject": [{ "subjectId": 1, "name": "Backend", "color": "#8b5cf6", "minutes": 410, "weeklyGoal": 360, "avgRating": 4.2 }],
  "recentSessions": [{ "id": 42, "subjectId": 1, "subject": { "id": 1, "name": "Backend", "color": "#8b5cf6" }, "topic": "...", "kind": "pratica",
                       "startedAt": "...", "endedAt": "...", "minutes": 63, "rating": 4, "summary": "...", "xp": 96 }],
  "achievements": [{ "code": "hours_50", "name": "50 horas", "description": "3.000 min acumulados.", "icon": "50H",
                     "unlocked": false, "unlockedAt": null, "progress": { "current": 2540, "target": 3000, "fraction": 0.85 } }]
}
```
- Todo "dia" é o dia de `endedAt` no fuso `APP_TZ`; semana de segunda a domingo; `month` é o mês civil atual.
- `day`: hoje (fuso `APP_TZ`). `profile.streak` é o **streak exibido**: 0 se `lastStudyDay` for anterior a ontem (doc 05), sem regravar o Profile.
- `today.xp`: XP das sessões de hoje + XP das missões coletadas hoje.
- `week.goalMinutes`: soma das metas semanais de todas as matérias.
- `avgRating`: média das notas dos últimos 30 dias (contando hoje), uma casa decimal; `null` sem sessões.
- `bestHours`: faixa de 3 h seguidas (sem atravessar a meia-noite) com mais minutos nos últimos 30 dias, pela hora local de início das sessões; `endHour` é exclusivo (19 → 22 = "19h–22h"); `null` sem sessões.
- `heatmap`: só dias com estudo, de `heatmapRange.from` (segunda-feira de 11 semanas antes, para 12 colunas completas) até hoje.
- `bySubject`: `minutes` na semana atual e `avgRating` dos últimos 30 dias (`null` sem sessões), na ordem de criação.
- `recentSessions`: as 4 sessões mais recentes (por `startedAt`), no formato de `GET /api/sessions`.
- `achievements`: catálogo completo (ordem do doc 05). `progress` vem de `achievementProgress`: conquistas de contagem
  usam sessões, minutos acumulados ou o streak exibido; as de uma sessão só (`early_bird`, `night_owl`, `perfect_focus`)
  são 0 ou 1; desbloqueadas são sempre 100%.

## Missões do dia

### `GET /api/quests`
```json
{
  "day": "2026-11-23",
  "resetsAt": "2026-11-24T03:00:00.000Z",
  "items": [
    { "code": "study_30", "title": "Estudar 30 min hoje", "xp": 25, "progress": 95, "target": 30, "status": "claimable" },
    { "code": "two_summaries", "title": "Escrever 2 resumos", "xp": 15, "progress": 2, "target": 2, "status": "claimed" },
    { "code": "quality_session", "title": "Sessão de qualidade (25 min, nota 4+)", "xp": 30, "progress": 0, "target": 1, "status": "in_progress" }
  ]
}
```
`status`: `in_progress | claimable | claimed`.

`day` é hoje no fuso `APP_TZ`; `resetsAt` é a próxima meia-noite nesse fuso (em UTC). O progresso conta só as sessões
de hoje (dia de `endedAt`) e não é limitado à meta.

### `POST /api/quests/:code/claim`
`201` com `{ "xpGained": 25, "xpBefore": 1430, "xpTotal": 1455, "levelBefore": 5, "level": 5, "levelUp": false }`.
`409` se já coletada hoje; `400` se a missão não estiver completa; `404` se o código não existir.
A coleta grava o `QuestClaim` e soma o XP ao `Profile` na mesma transação. A unicidade `(day, code)` do banco garante
uma coleta só, mesmo com requisições simultâneas (a perdedora recebe `409`).

## Saúde

### `GET /api/health`
Sem autenticação. `200 { "ok": true }` se o banco responde a `SELECT 1`; `503 { "ok": false }` caso contrário (o erro vai para o log).

## Rotas futuras (V2/V3)

`/api/topics`, `/api/notes` (com `?q=` para busca), `/api/export`, `/api/reviews/due`, `/api/ai/summarize`,
`/api/ai/flashcards`, `/api/ai/weekly-report`. Contrato detalhado quando a fase começar.

## Validação

Toda entrada passa por validação de esquema (planejado: `zod`, a adicionar às dependências) antes de tocar no banco.
Campos desconhecidos são ignorados; textos são tratados como texto puro (a interface escapa na renderização).
