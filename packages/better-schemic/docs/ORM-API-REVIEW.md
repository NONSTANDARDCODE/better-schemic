# Revisão da API do ORM — better-schemic vs. Drizzle, better-drizzle e Surqlize

> **Tipo:** análise de API / proposta de melhorias (não é uma especificação implementada).
> **Data:** 2026-11-28.
> **Escopo:** a superfície pública de `better-schemic/orm` (delegates, `where`, `include`, `select`,
> agregações, escritas, transações, graph, plugins, erros, logger/AOT) comparada com quatro fontes:
> `almeidazs/better-drizzle`, `orm.drizzle.team`, `better-drizzle.com` e `surrealdb/surqlize`.
>
> **Status da implementação:** as 16 sugestões da versão resumida (`ORM-API-SUGGESTIONS.md`) foram
> implementadas e testadas. O item S1 (live queries) e o store reativo relacionado **não** foram
> implementados — continuam fora de escopo por decisão explícita (`ROADMAP.md`, seção "Removed").
>
> **Como ler:** a §3 é a matriz; a §5 contém as 18 sugestões com estado atual, proposta concreta e
> custo; a §6 lista o que **não** copiar; a §7 é o plano de implementação. Todos os exemplos de
> "proposta" são pseudocódigo de API — ilustram o *shape* desejado, não código existente.

---

## 0. Resumo executivo

**Veredito:** a API atual já é significativamente mais rica que um "CRUD wrapper" típico e, em
vários pontos (escrita atômica, resolver de alvo único, delta, ajustes com guarda, AOT, DDL e
migrações na mesma origem de verdade), está **à frente** de better-drizzle e de surqlize. O que
falta não é "mais um ORM", e sim fechar **cinco lacunas de experiência** e limpar **uma dívida de
documentação**:

| # | Lacuna | Prio | Impacto |
|---|--------|------|---------|
| S1 | **Live queries / changefeeds não existem** (removidas no M20) e a documentação ainda afirma que existem | P0 | Surqlize tem real-time como feature de vitrine; hoje o usuário que procura `client.live()` não encontra nada. Ao mesmo tempo os docs mentem. |
| S2 | **Prepared statements tipados** (`param()` + `.prepare()` + `.execute()`) | P0 | better-drizzle transforma hot paths em statements reutilizáveis com types preservados. Temos `ParamRef`/`surql.$`, mas sem o façade de execute. |
| S3 | **Alvo único de `findUnique`/`update`/`delete` é validado em runtime** | P0 | `UniqueTargetRequired` poderia ser erro de compilação usando o `SchemaIndex` que já existe. |
| S4 | **Somente filtros em forma de objeto** (`{ age: { gte: 18 } }`) | P0 | Surqlize/Drizzle oferecem callbacks tipados (`u => u.age.gte(18)`). Temos a máquina (`FieldRef`/`fragOf`) no graph — falta expor em `where`/`select`/`orderBy`. |
| S5 | **Docs inconsistentes com o runtime** (`live`/`changes`) + falta de guia comparativo | P0 | Custo zero, risco zero, confiança alta. |

A seguir (P1): `client.batch()` tipado, `signal`/`requestTimeout`/`retry` por query,
validação `safeParse`/`parse` com modos e issues agregadas, `fn`/`api` declarativos, docs para
agentes (`llms.txt` + skill), graph composável dentro de projeções e helpers de linha única
(`.val()`/`.at()`; `only: true` já existe).

**Princípio orientador:** melhorar a API **sem trair as decisões de arquitetura** que nos diferenciam —
schema único em TypeScript (sem codegen), escape hatch raw sempre disponível, compilação
server-free (`.toSQL()`/`$sql`) e AOT do Bun. Onde um recurso concorrente exige duplicar o compilador
ou esconder SQL, a sugestão é uma *adapter fina*, não uma reescrita.

---

## 1. Metodologia e fontes analisadas

| Fonte | O que foi lido | O que se extraiu |
|-------|----------------|------------------|
| <https://github.com/almeidazs/better-drizzle> | README completo do repo (455 commits, 394 stars, zero dependências, Drizzle 1.x RC), tabela "what you stop writing", seções de relações, paginação, not-found, prepared statements, JSONB, `$where`, locks, transações, plugins, performance, AI agents | Filosofia de "wrapper, não substituto"; glue elimination; plugins como superfície de extensão; docs honestas sobre limitações e performance |
| <https://orm.drizzle.team/> | Home + índice de documentação + roadmap/release log completo (v0.32 → v1.0 beta) | Direção da base: SQL-first, `defineRelations`, RQB v1→v2, dialetos, validadores, realtime, migrations alternation engine, docs para agentes |
| <https://better-drizzle.com/> | Home, getting-started, why, vs Drizzle, vs Prisma, migrações, `model-api`, `llms-full.txt` (~16k linhas) | Detalhe fino da API: `ThrowingResult`, `param()`/`.prepare()`, `updateEach`, `upsertMany`, `skipDuplicates`, `$model`/`$where`, `explain`, hooks, tenant/cache/soft-delete, support matrix, FAQ |
| <https://github.com/surrealdb/surqlize> | README completo (2.744 linhas) — schema `t.*`, defaults/computed/classes, CRUD, validação, `fn`/`api`, batch, transações, live queries, DDL/migrations, store reativo + React/Vue/Svelte/Solid, filtros/funções, grafo recursivo, multi-session, comparison table, perf | Profundidade SurrealDB-native: real-time tipado, validação opt-in, fluent callbacks, graph traversal recursivo, store reativo, migrações a partir do mesmo schema |

Fontes internas confrontadas: `src/surreal/orm/**` (`delegate.ts`, `types/{where,include,select,write,client,transaction}.ts`, `compiler/**`, `client.ts`, `graph.ts`, `execute.ts`, `errors.ts`, `plugins.ts`), `README.md` do pacote, `docs/ORM-COVERAGE.md`, `docs/orm-syntax-map.md`, `ROADMAP.md` (M19/M20 e seção "Removed"), `CHANGELOG.md`.

---

## 2. Perfil dos projetos comparados

### 2.1 Drizzle ORM (`orm.drizzle.team`)

Drizzle é um **query builder SQL-first**, não um ORM de repository. A superfície que importa para
nós:

- **Schema em TypeScript** por dialeto, com `defineRelations(schema, cb)` separado das tabelas.
- **Dois estilos de consulta**: builder fluente (`db.select().from().where(eq(...))`) e *relational
  query builder* (`db.query.users.findMany({ with: {...} })`), que v2 tornou mais poderoso.
- **Escape hatch onipresente**: `sql` tag, `sql.placeholder`, `$dynamic()`, CTEs, `INSERT ... SELECT`,
  janelas, `RETURNING`, `ON CONFLICT`.
- **Ecossistema**: drizzle-kit (`generate`/`migrate`/`push`/`pull`/`check`), drizzle-seed, Studio,
  validadores (zod/valibot/typebox/arktype/effect-schema) movidos para dentro do pacote no beta,
  cache, read replicas, realtime, ESLint plugin, docs para agentes (MCP, skills, `llms.txt`).
- **Direção recente**: v1.0 beta com MSSQL/CockroachDB, engine de migração reescrita e "Relational
  Query Parts". O roadmap é na prática uma defesa de **transparência SQL + amplitude de dialeto**.

**Lição para nós:** não tentar ser "Prisma para SurrealDB". Nossa vantagem é o *schema como código*
que alimenta DDL + ORM + migrações, com SQL explícito e previsível (`.toSQL()`, `$sql`). Drizzle
mostra que a confiança do usuário vem de poder ver o SQL e de um ecossistema de ferramentas ao redor
do mesmo schema.

### 2.2 better-drizzle (`github.com/almeidazs/better-drizzle`)

Dependência zero; **só** Drizzle 1.x RC + `defineRelations`. Frase-síntese: *"Keep Drizzle's
type-safety. Drop the query glue you rewrite in every service."*

Superfície (model delegate por tabela):

```ts
const client = better(drizzle({ client: pool, relations }))

await client.users.findMany({
  where: { posts: { some: { published: true } } },
  include: { posts: { where: { published: true }, take: 3 }, _count: { select: { posts: true } } },
})
```

- **Reads**: `findMany`, `findFirst`, `findOne` (alias), `findUnique` (alvo pinado por PK/unique),
  `count`, `exists`, `paginate`, `cursor`. Todos os reads são *thenables* com `.explain()` e
  `.prepare()`.
- **Not-found honesto**: `findUnique()` → `Row | null`; `.throw()` (com factory opcional) → `Row`.
- **Prepared**: `param('email')` infere o tipo da coluna; `.prepare('users.by-email')` +
  `.execute({ email })` com types preservados. Transformações de plugin e hooks *before* rodam uma
  vez no prepare; *after* a cada execute.
- **Writes**: `create`/`createMany` (`skipDuplicates`), `update`/`updateMany`/`updateEach`,
  `upsert`/`upsertMany`, `delete`/`deleteMany`, atualizações atômicas (`increment`, `toggle`, ...),
  JSONB dot paths com `jsonb_set`, relation writes (`connect`/`disconnect`/`set`, many-to-many via
  `.through()`).
- **Escape hatches**: `$where()` compila o filtro tipado para `SQL` do Drizzle;`$raw`/`$executeRaw`
  na mesma conexão e dentro da transação.
- **Transações**: callback recebe um client completo; savepoints aninhados, `afterCommit`/
  `afterRollback`, retries por deadlock/serialização, níveis de isolamento.
- **Plugins**: `soft-delete`, `timestamps`, `uuid`, `zod`, `ata`, `rules` (+ ESLint), `cache` (+ Redis),
  `tenant`, `auth`. Plugins adicionam *operation args* tipados (`findMany({ deleted: 'only' })`).
- **Performance**: benchmarks por paridade de API — 9,1× mais rápido em carregar relações,
  demais reads ~9%, writes ~5%, prepared ~4%.
- **AI**: skill instalável (`npx skills add ...`), `llms.txt`, `llms-full.txt`, `.md` por página,
  "copy prompt" no site.

**Lição para nós:** o produto é a **remoção de glue**, não a abstração da linguagem. Os melhor
sucedidos recursos são os que eliminam código repetitivo *sem* esconder o motor. O tratamento de
"not found" e de prepared statements é exemplar de API que fala a verdade sobre tipos.

### 2.3 better-drizzle.com (site de documentação)

O site não acrescenta API nova, mas é uma aula de **comunicação de API**:

- "The same query, without the glue" — lado a lado, Drizzle cru vs. uma chamada.
- Tabela "How it compares" (better-drizzle / Drizzle / Prisma) e páginas explícitas de
  limitações/trade-offs (`groupBy`, `sum`, window functions, `INSERT ... SELECT`, hot paths).
- Support matrix por dialeto; avisos de estabilidade (cache/tenant experimentais).
- Depoimentos organizados em torno de dores reais ("parei de copiar helper de paginação",
  "manter a porta aberta para raw SQL é o que torna o wrapper seguro de adotar", "`.explain()` à
  mão na query").
- "Works with your agent": skill + docs em Markdown + ações de copiar página.

**Lição:** a percepção de qualidade da API depende tanto do shape quanto da **explicação das
fronteiras**. Hoje temos `orm-syntax-map.md` e `ORM-COVERAGE.md` (excelentes), mas falta uma página
de "por que / comparado com" e uma superfície para agentes.

### 2.4 Surqlize (`github.com/surrealdb/surqlize`)

ORM SurrealDB-native (status `dev`, ~97 stars, SDK 2.x como peer, servidor ≥ 3.0). É o concorrente
mais próximo em *domínio*, não em filosofia: ele **ensina um novo schema language** (`t.*`) e uma
query builder fluente.

- **Schema code-first**: `table(name, shape)`, `t.string()/option/union/literal/record/set/array`,
  `.default()` (valor, função ou `expr()`), `.computed()` (read-only, `DEFINE FIELD ... COMPUTED`),
  classes ligadas à tabela (linhas são instâncias), `edge(from, name, to, fields)`.
- **Query builder fluente tipado**: `db.select('user').where(u => u.age.gte(18)).return(u => ({...}))`;
  `t.infer<typeof query>`; `.only()` emite `ONLY` e muda o tipo para um objeto; `.val()`/`.at()`
  client-side; objetos de filtro/ordenação também aceitos (mesmo SQL).
- **CRUD completo**: `create` (`.set/.content/.merge/.replace/.patch/.unset`), `insert`
  (`.fields().values()`, `ignore`, `onDuplicate` com `+=`), `upsert`, `update`, `delete`, `relate`
  (cartesian product), todos com `return('before'|'after'|'diff'|'none')` ou projeção.
- **Validação opt-in**: `db.validated()` (ou `.validated(false)` por query), `safeParse`/`parse` com
  modos `create`/`update`/`row`, `ValidationError` com `issues` (`{ path, expected, received,
  message }`) **agregando todos os campos**. Há uma tabela explícita do que cada write retorna.
- **Live queries**: `db.live('user').where(...).return(...).fetch(...)`, `subscribe` (callback ou
  one-step), async-iterable, união `LiveMessage` com `KILLED`, `.diff()` (JSON Patch), managed vs.
  unmanaged (projeção não sobrevive a reconnect — documentado honestamente).
- **Cancelamento/timeout/retry**: `.signal()`, `.requestTimeout()`, `.retry()`, `db.withSignal(signal)`
  por request; `db.batch(q1, q2, ...)` atômico com tupla tipada.
- **Funções e API**: `fn('greet', [t.string()], t.string())` + `db.run()`, `api('/echo', {...})` +
  `db.api(echo).post(...)`; Standard Schema em todo `t.*`.
- **Grafo**: `.out()/.in()` multi-hop tipados, filtro no meio do caminho
  (`g('authored').where(e => ...)`), `.select()` para materializar, `recurse`/`collect`/`shortest`,
  `db.lookup.to/from`.
- **Store reativo**: `createStore(db)` → `store.query()` com `subscribe`/`getSnapshot`, writes
  otimistas/offline com merge e IndexedDB, bindings React/Vue/Svelte/Solid.
- **DDL/migrations do mesmo schema**: `generateSchema`, `surqlize plan/migrate/rollback`,
  permissões tipadas com `where((row, { auth }) => ...)`.
- **Multi-session**: sessions forkadas sobre uma conexão, sem pool próprio (o SDK multiplexa).

**Lição:** em SurrealDB, **real-time, validação e grafo são parte do produto**, não acessórios. É o
único concorrente que cobre nativamente o *INSERT/UPDATE com defaults* e o *reconnect de live query*
com tipos honestos. Também é o que melhor documenta limitações ("filtering a live query needs ≥3.0",
"unmanaged projection goes silent after reconnect", "aborting means stop waiting, nothing more").

---

## 3. Matriz comparativa

Legenda: ✅ coberto; ◐ parcial/diferente; ❌ ausente; — não se aplica.

| Dimensão | better-schemic | better-drizzle | Drizzle | Surqlize |
|----------|----------------|----------------|---------|----------|
| Schema em TS, sem codegen | ✅ `s.*` + `defineFunction` | ✅ reusa Drizzle | ✅ | ✅ `t.*` |
| DDL + migrações do mesmo schema | ✅ `sc generate`/migrate | ❌ (drizzle-kit) | ✅ (kit) | ✅ (`surqlize`) |
| Delegate por tabela | ✅ (model + relation) | ✅ | ◐ `db.query` | ◐ builder por tabela |
| `where` tipado por família | ✅ objeto + operadores SurrealQL | ✅ objeto (`some/every/none/is`) | ✅ `eq/and/...` | ✅ objeto **e** callback |
| Filtros via relação | ✅ `is/isNot/some/every/none` | ✅ | ◐ manual | ✅ callbacks de grafo |
| Callback tipado em `where`/projeção | ◐ só no graph | ❌ | ✅ (expressões) | ✅ (nucléar) |
| `include` aninhado / `_count` | ✅ (links, edges, `_count`) | ✅ (batched, per-level) | ✅ `with` | ✅ `fetch` + projeção |
| Aggregation / GROUP / SPLIT | ✅ `aggregate` (com proteção de operandos) | ❌ (raw) | ✅ SQL | ✅ `groupBy`/`split` |
| Paginação offset + keyset | ✅ (`paginate`/`cursor`, valores stored) | ✅ | ◐ manual | ◐ `start`/`limit` |
| `findUnique` com alvo único | ✅ runtime `UniqueTargetRequired` | ✅ type-level | — | ◐ `.only()` |
| `.throw()` / not-found | ✅ reads + writes | ✅ `.throw(factory)` | — | ◐ arrays + `.val()` |
| Escrita atômica/ajustes | ✅ `increment/append/union/remove` + `when/else/coalesce` | ✅ `increment/toggle/...` | ✅ SQL | ✅ `+=`/`-=` |
| Upsert com delta atômico | ✅ `upsertDelta` | ❌ | ◐ `ON CONFLICT` | ◐ `onDuplicate` |
| Batch multi-statement público | ◐ implícito por write | ◐ `createMany` etc. | ✅ `db.batch` | ✅ `db.batch` tupla |
| Prepared statements tipados | ◐ `ParamRef`/toSQL, sem façade | ✅ `param()`/`.prepare()` | ✅ `sql.placeholder` | ◐ builders imutáveis |
| `.explain()` / preview SQL | ✅ `.explain()` + `.toSQL()` + `$sql` | ✅ `.explain()` | ✅ `EXPLAIN` | ◐ `__display` |
| Transações + retry + afterCommit | ✅ (isolation reportado como unsupported) | ✅ (+ níveis) | ✅ | ✅ callback/manual |
| `signal`/timeout/retry por query | ◐ no raw/transaction | ❌ | ◐ drivers | ✅ completo |
| Live queries / changefeeds | ❌ (removido; docs desatualizadas) | ❌ | ◐ realtime beta | ✅ completo |
| Store reativo / bindings UI | ❌ | ❌ | ◐ live collections | ✅ 4 frameworks |
| Validação em runtime | ✅ codec-validate writes; erros com `issues` | ✅ plugin zod/ata | ✅ validadores | ✅ `validated()` + `safeParse` |
| Defaults/computed no write type | ✅ `$default`/`$value`/`$computed` | ◐ plugin | ✅ `$defaultFn` | ✅ `.default()`/`.computed()` |
| Classes ligadas à tabela | ❌ | ❌ | ❌ | ✅ |
| Grafo / travessia recursiva | ✅ `graph()` (out/in/both/repeat/collect/shortest) | ❌ | ❌ | ✅ expressões em projeção |
| KNN / busca textual | ◐ `near`, `fn.search.rrf`, `matchesFullText` | ❌ | ◐ SQL | ✅ `knn()` + scores |
| `fn`/API tipados | ✅ shortcuts + `fn.call`/`api.get` | ❌ | — | ✅ `fn()`/`api()` declarativos |
| Plugins/hooks com args tipados | ✅ | ✅ | ◐ | ❌ |
| Multi-conexão/contexto | ✅ `$withContext`/`$forTenant`/sessions | ◐ tenant plugin | ✅ read replicas | ✅ sessions |
| Erros normalizados | ✅ `OrmError` + `is*` helpers | ✅ `BetterDrizzleError` | ✅ `DrizzleQueryError` | ✅ `OrmError` |
| Docs para agentes | ◐ `describeSchema()` | ✅ skill + llms.txt | ✅ MCP + skills | ◐ README + docs/ |
| Benchmarks de paridade | ❌ (gates removidos) | ✅ | ✅ | ✅ build-only |

---

## 4. O que já estamos à frente (e deve ser preservado)

Antes das sugestões, o que a comparação mostra como **vantagens reais** — qualquer mudança deve
preservá-las:

1. **Uma origem de verdade.** O mesmo `s.*` alimenta DDL, migrações, validação por codec, tipos do
   ORM e `describeSchema()`. better-drizzle precisa de Drizzle + relations; surqlize tem DDL próprio
   mas sem o ecossistema de migrações do nosso kit.
2. **Resolver de alvo único baseado em índice.** `findUnique`/`update`/`delete` usam metadados de
   índice UNIQUE (inclusive composto), e `upsert` é **strict por padrão** — nunca cria por acidente.
   É mais seguro que o `upsert` de melhor-drizzle e que o `.set()` permissivo de surqlize.
3. **`upsertDelta` em uma única statement** com `before`/`after`/delta de valores *decodificados* —
   nenhum concorrente oferece equivalente.
4. **Ajustes com guarda server-side** (`when`/`else`/`coalesce`) sem read-modify-write; melhor que
   `increment` simples e que `+=` de surqlize.
5. **Agressores tipados contra erro silencioso.** `aggregate` valida o tipo do operando porque
   `math::*` responde `0`/`null`/`{}` para não-números; `cursor` exige chave final única. É exatamente
   o tipo de "DX debt" que better-drizzle e surqlize também combatem, mas aqui vai mais longe.
6. **Preview server-free** (`.toSQL()` e `$sql.<op>()` com transform de plugin aplicado) +
   `.explain()` separado. Melhor que o `@__display` de surqlize e tão bom quanto better-drizzle.
7. **AOT + static ORM surface** (`sc generate:orm`, `OrmSurface`, factory com cache `weak`). Nenhum
   concorrente tem uma história de compilação AOT tão concreta.
8. **Graph traversal já no delegate** (`from().graph()` com `repeat`/`collect`/`shortest`, edge
   steps, tagged template) e integrado ao pipeline de prepared reads.
9. **Escape hatches sem culpa** (`$raw`, `$query`, `$unsafe` com opt-in, `TypedBoundQuery`,
   `selectQuery`, `fn.expr` como fragment). Alinhado com o depoimento mais citado do site do
   better-drizzle: manter a porta aberta é o que torna o wrapper seguro.
10. **Sem pool próprio / BYO connection** — mesma decisão correta de surqlize.

---

## 5. Sugestões detalhadas

Cada sugestão segue o formato: **Estado atual → O que os outros fazem → Proposta → Impacto DX →
Custo/Risco → Arquivos**.

### P0 — fechar lacunas de superfície e confiança

#### S1. Live queries / changefeeds: decidir, documentar e (re)introduzir um mínimo tipado

**Estado atual.** `ROADMAP.md:576-581` registra que live/changes foram **removidos** deliberadamente
no slimming do M20. Porém `docs/ORM-COVERAGE.md` ainda os lista (`ClauseNotSupportedInLive`,
`LiveInTransaction`, `LiveQueryUnsupported`, "tenant runtime scope on ... `live`, `changes`"), e
`types/client.ts`, `types/logger.ts`, `types/context.ts`, `logger/logger.ts` e
`examples/orm/_kit.ts` ainda carregam strings/ícones para essas operações. `OrmErrorCode` **não**
tem códigos para elas, e não há `live.ts` nem `changes.ts` em `src/surreal/orm`.

**O que os outros fazem.** Surqlize tem `LIVE SELECT` como feature de vitrine: builder fluente,
`subscribe` com unsubscribe, async-iterable, união `LiveMessage` com `KILLED` (o tipo força o
narrowing), `.diff()` para JSON Patch, managed subscriptions que sobrevivem a reconnect — e avisos
honestos de que projeções são *unmanaged* e de que filtros exigem servidor ≥3.0.

**Proposta.** Em duas etapas:

1. **Imediato:** limpar as referências mortas em `ORM-COVERAGE.md`, `types/client.ts`,
   `types/logger.ts`, `types/context.ts`, `logger/logger.ts`, `examples/orm/_kit.ts` e
   `orm-syntax-map.md`, e registrar a decisão em `ROADMAP.md` (já registrada) + `CHANGELOG.md`.
   Zero risco.
2. **Se real-time for prioridade de produto:** reintroduzir um *núcleo* menor que o de surqlize:

```ts
const sub = await client.users.live({
  where: { active: true },          // reusa o Where existente
  select: { id: true, name: true }, // reusa a projeção existente
  diff: false,                      // true → JsonPatchOp[]
  signal: req.signal,               // opcional
})
const off = sub.subscribe((msg) => {
  if (msg.action === "KILLED") return          // união tipada
  msg.value.name                                // decodificado pelo codec
})
for await (const msg of sub) { /* ... */ }
await sub.kill()
```

   Reaproveitar: compiler de `select`/`where`, decode, hooks/logger (os ícones já existem),
   `normalizeError` e `$withContext`. **Não** reintroduzir changefeeds completos, store reativo nem
   bindings de framework na primeira rodada.

**Impacto DX.** Hoje o usuário SurrealDB procura real-time e não encontra; pior, os docs prometem.
Depois: uma única API tipada, com o mesmo `where`/`select` de sempre e erro explícito quando a
projeção não puder ser gerenciada pelo SDK.

**Custo/Risco.** Etapa 1: trivial. Etapa 2: médio-alto (reconexão, `KILLED`, diff, transporte) —
deve ser um milestone separado com testes live.

**Arquivos:** `docs/ORM-COVERAGE.md`, `src/surreal/orm/types/{client,logger,context}.ts`,
`src/surreal/orm/logger/logger.ts`, `examples/orm/_kit.ts`, novo `src/surreal/orm/live.ts`,
`test/surreal/unit/orm-live.test.ts`. (Códigos de erro novos só na etapa 2.)

#### S2. Prepared statements tipados (`param()` + `.prepare()` + `.execute()`)

**Estado atual.** Já existe infraestrutura: `ParamRef`/`surql.$` (`pure.ts:4552-4578`) é aceito em
`FilterInput<T>` (`types/where.ts:51-52`), `defineParam` em DDL, `.toSQL()` e `$sql` devolvem SQL +
binds sem rodar. Falta o *façade* que transforme um read em um statement reutilizável com valores
tipados.

**O que os outros fazem.** better-drizzle: `param('email')` infere do campo, `.prepare('users.by-email')`
compila uma vez (plugins/before-hooks inclusos) e `.execute({ email })` reexecuta com novos valores —
`execute({ email: 1 })` é erro de tipo. Drizzle: `sql.placeholder`. Surqlize: builders imutáveis +
`db.prepare` com `t.*`.

**Proposta.** Expor `param` e `.prepare()` no read thenable (que já carrega `.explain()`/`.toSQL()`):

```ts
import { param } from "better-schemic/orm"

const byEmail = client.users
  .findUnique({ where: { email: param<string>("email") } })
  .prepare("users.by-email")

const user = await byEmail.execute({ email: "a@b.dev" }) // Row | null
await byEmail.toSQL()                                     // preview sem binds de execução
```

   Também aceitar `surql.$.email.as<string>()` como parâmetro (já existe) para não criar dois
   mecanismos. Na implementação, reutilizar `execute.ts::sqlPreview`/`statementParts` e o pipeline de
   prepared reads — **nenhum novo compilador**. Regras de hook: `beforeQuery`/transform uma vez no
   prepare; `afterQuery`/cache a cada execute (como better-drizzle).

**Impacto DX.** Hot paths deixam de reconstruir SQL, mantêm types e ficam naturalmente AOT-friendly —
o que casa com M20. É o recurso mais "barato" de copiar porque 80% já está implementado.

**Custo/Risco.** Médio. Risco principal: semântica dos hooks e nomes de bind colidindo com `surql.$`.
Testes: `orm-prepared.test.ts` + assertion de tipos.

#### S3. Tornar o alvo único de `findUnique`/`update`/`delete` um erro de compilação

**Estado atual.** `delegate.ts:240-247` documenta que `findUnique` exige `where.id` ou índice
UNIQUE de campo único e falha em runtime com `UniqueTargetRequired`. O `SchemaIndex` já pré-computa
`uniqueFields` e `multiUnique` (`meta.ts:97-102`, `compiler/shared.ts:276`).

**O que os outros fazem.** better-drizzle: "`where` must pin one row by a primary or unique key" —
é parte da assinatura; o erro aparece no editor.

**Proposta.** Elevar a checagem para o tipo do args usando o índice:

```ts
await client.users.findUnique({ where: { email: "a@b.dev" } }) // ✅ índice UNIQUE
await client.users.findUnique({ where: { age: 30 } })          // ❌ type error
await client.accounts.findUnique({
  where: { tenant: "acme", email: "a@b.dev" },                 // ✅ UNIQUE composto
})
```

   Manter a checagem em runtime como defesa para delegates dinâmicos (`repository(name)`,
   schemaless). O tipo de retorno de `findUnique` já é "pode faltar" + `.throw()` — preservar.

**Impacto DX.** Transforma um erro que hoje só aparece em produção (ou em teste live) em
autocompletação. É o mesmo princípio de `cursor` exigir chave final única — consistência interna.

**Custo/Risco.** Médio-alto em types (é onde o projeto mais investiu); risco de regressão em
schemaless/delegates dinâmicos. Mitigar com overload de escape explícito (`asUnique`).

#### S4. Callbacks tipados como forma alternativa de `where`/`select`/`orderBy`

**Estado atual.** `where` é objeto (`{ age: { gte: 18 } }`), `select` é mapa de booleanos/expressões,
`orderBy` é array. O graph já aceita callbacks via `FieldRef`/`fragOf`
(`graph.ts`, M19.2/M19.3) — a máquina existe, mas não é reutilizada nos reads normais.

**O que os outros fazem.** Surqlize faz do callback o centro da API (`u => u.age.gte(18)`,
`u => ({ name: u.name })`) e ainda aceita objeto com o mesmo SQL. Drizzle usa expressões
(`eq(u.age, 18)`). better-drizzle prefere objeto puro — e paga em descoberta de API.

**Proposta.** Aceitar as duas formas, sem substituir a atual:

```ts
await client.users.findMany({
  where: (u) => u.age.gte(18).and(u.tags.containsAny(["db", "graph"])),
  select: (u) => ({ id: u.id, name: u.name, upper: u.name.uppercase() }),
  orderBy: (u) => u.age.desc(),
})
```

   Regras: (a) callback é executado **na compilação**, com `FieldRef`, e vira a mesma IR do objeto —
   nada de closures por linha; (b) objeto continua canônico para queries dinâmicas e AOT; (c) proibir
   callback que chame I/O ou capture valores mutáveis (o tipo do parâmetro é `FieldRef`, não a row);
   (d) documentar equivalência no `orm-syntax-map.md`.

**Restrições AOT (verificação adicional).** `bun build --compile --aot` exige *layout fixo*: todo
membro novo do `Client`/delegate precisa ser **declarado na classe e atribuído no construtor**
(`client.ts:139-143` proíbe `Object.assign` por isso); delegates são getters `Object.defineProperty`
(caminho lento) e o `sc generate:orm` emite getters estáticos que satisfazem `OrmSurface` — qualquer
API de callback nova tem de entrar em `OrmSurface` **e** no gerador. `setup`/`transform` de plugin são
síncronos por contrato, então o callback não pode exigir `await` no compile; a ausência de
logger/hooks/plugins não pode alocar nada; nomes com `$` são reservados e `then` é proibido
(`assertMemberAvailable`); o padrão `const A extends …` + `NoInfer` não pode ser alargado pelo
parâmetro do callback.

**Impacto DX.** É a maior melhoria de *autocomplete* disponível sem mudar o compilador. Resolve a
principal vantagem visível de surqlize na demo "TypeScript knows the exact return type".

**Custo/Risco.** Médio. Risco de duplicar semântica (objeto vs. callback) — mitigado se ambos
convergirem para a mesma IR e houver testes de paridade de SQL. Teste obrigatório:
`aot-orm-surface.test.ts` com o novo membro.

#### S5. Limpar docs obsoletas e publicar um guia "comparado com"

**Estado atual.** Além das referências mortas a `live`/`changes` (S1), a verificação encontrou:
`AGENTS.md` ainda nomeia `betterSchemic`/`createBetterSchemic` como factories do ORM (renomeadas para
`orm`/`createOrm`; `betterSchemic()` hoje é o plugin AOT do Bun); `docs/ORM-COVERAGE.md:4` afirma
"89 probes" enquanto `docs/orm-syntax-map.md:5` diz que a suíte executável de probes foi removida;
comentários em `types/select.ts:501` e `semantic.ts:3` falam em "combine" quando a operação é
`aggregate`; placeholders `// M1:`/`// M4` permanecem em `orm/index.ts`, `client.ts`, `delegate.ts` e
README; `examples-manifest-orm.json` carrega um `source.commit/hash` obsoleto. Não há uma página que
responda "venho do Prisma/Drizzle/better-drizzle/Surqlize, como faço X aqui?".

**O que os outros fazem.** better-drizzle.com tem `vs Drizzle`, `vs Prisma`, "migrating from ...",
support matrix e limitações explícitas; surqlize tem comparison table no README; Drizzle tem
páginas de gotchas e upgrade.

**Proposta.** (a) corrigir as referências mortas; (b) transformar este documento em uma página
enxuta `docs/ORM-COMPARISON.md` com o mapa de chamadas; (c) adicionar ao README um bloco
"Know better-drizzle / Prisma / Surqlize?" com 5 equivalências.

**Impacto DX.** Custo quase zero; elimina a pior forma de dívida de DX — documentação que promete
uma API inexistente.

**Custo/Risco.** Baixo. Arquivos: `AGENTS.md`, `docs/ORM-COVERAGE.md`, `docs/orm-syntax-map.md`,
`README.md`, `src/surreal/orm/{index,client,delegate}.ts`, `types/select.ts`, `semantic.ts`,
`examples-manifest-orm.json`, novo `docs/ORM-COMPARISON.md`, `CHANGELOG.md`.

### P1 — ergonomia e poder expressivo

#### S6. `client.batch()` público, atômico e com tupla tipada

**Estado atual.** `execute.ts` já executa múltiplas statements em um round-trip com transação
implícita; `writes.ts` usa isso para `createMany`/`updateEach`/`upsertMany`. Não há API pública para
"rode estas 3 queries diferentes juntas e me dê uma tupla".

**O que os outros fazem.** Surqlize: `db.batch(q1, q2, q3)` — uma request, tupla tipada, `.retry()`,
`.signal()`, `.requestTimeout()`, e falha rápido se usado dentro de transação interativa. Drizzle:
`db.batch([...])`.

**Proposta.**

```ts
const [user, post, total] = await client.batch(
  client.users.create({ data: { name: "A", email: "a@b.dev" } }),
  client.posts.create({ data: { title: "Hi", author: "a@b.dev" } }),
  client.users.count({ where: { active: true } }),
).retry({ attempts: 3 })
```

   Implementar como adaptação sobre `execute`/`sqlPreview`; proibir dentro de `client.transaction`
   (já é atômico) com `OrmError` — mesma regra de surqlize.

**Impacto DX.** Substitui um padrão que hoje exige abrir transação manual para algo que é apenas
"uma rodada atômica". **Custo:** baixo-médio (o executor já faz o trabalho).

#### S7. `signal`, `requestTimeout` e `retry` por query + `withSignal` por request

**Estado atual.** `TransactionOptions` tem `retries`/`timeout`; raw tem `timeoutMs`; não há
modificadores no resultado lazy de read (que já suporta `.explain()`/`.toSQL()`).

**O que os outros fazem.** Surqlize: `.signal()`, `.requestTimeout(ms)`, `.retry()`, e
`db.withSignal(req.signal)` — pilhas de query baratas por request; documenta explicitamente que
abortar significa "parar de esperar", não cancelar no servidor.

**Proposta.**

```ts
const rows = await client.users
  .findMany({ where: { active: true } })
  .signal(req.signal)
  .requestTimeout(5_000)
  .retry({ attempts: 2 })

const scoped = client.withSignal(req.signal) // todas as operações
```

   Reutilizar o `RetryOptions` existente em `types/transaction.ts`. Avisar (docs) que write já
   enviado pode ter sido aplicado — mesma honestidade de surqlize.

**Impacto DX.** Essencial em serverless/edge; evita que cada service reinvente um wrapper de
AbortSignal. **Custo:** médio (depende do SDK para signal real).

#### S8. Validação explícita com `safeParse`/`parse`, modos e issues agregadas

**Estado atual.** Writes são codec-validados e `normalizeError` já reconhece `issues`
(`errors.ts:165-169`, `:249-256`). Falta: (a) API de validação no boundary da aplicação; (b) modos
`create`/`update`/`row`; (c) **todas** as issues, não só a primeira; (d) opt-out por query.

**O que os outros fazem.** Surqlize: `db.validated()`, `table.safeParse(body, { mode })`,
`ValidationError.issues` com `path`/`expected`/`received`/`message`, e tabela documentando o que
cada modo/write checa. better-drizzle: plugin `zod` com schemas em `client.users.$zod`.

**Proposta.**

```ts
const parsed = client.users.safeParse(body, { mode: "create" })
if (!parsed.success) return respond(400, parsed.error.issues)
await client.users.create({ data: parsed.data })

await client.users.insertMany({ data: trusted, validated: false }) // bulk confiável
```

   Aproveitar `fieldSchemaOf`/AOT (`better-schemic/aot`) para manter a validação barata.

**Impacto DX.** Move a validação para a borda da aplicação (onde os dados entram) sem criar um
segundo schema. **Custo:** médio. **Risco:** não alterar o que já é validado no write (compatibilidade).

#### S9. `fn`/`api` declarativos, ligados ao `defineFunction` da autoria

**Estado atual.** Temos `defineFunction` no root, `fn.call` dinâmico + um shortcut tipado por função
do schema, e `api.get/post/...` com genérico manual. Surqlize descreve `fn(name, params, returns)` e
`api(path, { post: { request, response } })` como valores tipados.

**Proposta.** Um descritor que viva no schema e alimente ambos os lados:

```ts
const greet = defineFn("greet", [s.string()], s.string())
await client.fn.call(greet, ["world"])   // retorno tipado sem genérico manual
const res = await client.api(echo).post({ text: "hi" }) // request/response tipados
```

**Impacto DX.** Remove dois genéricos manuais por chamada e mantém um único lugar para assinatura.
**Custo:** baixo-médio (já há `FnSurface<S>` e `ApiOperations`).

#### S10. Docs e skill para agentes (`llms.txt` + `SKILL.md`)

**Estado atual.** `describeSchema()` é uma excelente superfície machine-readable e o ROADMAP M19 a
destaca — mas não há `llms.txt`, `llms-full.txt`, `.md` por página nem skill instalável.

**O que os outros fazem.** better-drizzle e Drizzle entregam skill + docs Markdown + MCP/prompt.

**Proposta.** Publicar `llms.txt`/`llms-full.txt` apontando para este review, `ORM-COVERAGE.md`,
`orm-syntax-map.md` e exemplos; adicionar `skills/better-schemic/SKILL.md` com regras curtas
("use `where` objeto; use `.throw()`; nunca `$unsafe` sem comment; `.toSQL()` para inspecionar").

**Impacto DX.** Agentes passam a escrever a API atual em vez de alucinar Prisma/Drizzle.
**Custo:** baixo. **Risco:** manter sincronizado — gerar a partir dos docs existentes.

#### S11. Graph composável dentro de `select`/`where`

**Estado atual.** `delegate.from(anchor).graph(g => ...)` é poderoso, mas só ancora no delegate.
Surqlize permite `u.out('authored').out('post')` diretamente dentro de `.return()` e em `.where()`,
com tipo inferido.

**Proposta.** Reusar `FieldRef`/`fragOf` para expor steps em refs de linha:

```ts
await client.users.findMany({
  select: (u) => ({
    name: u.name,
    posts: u.graph((g) => g.out(Authored).out(Post)).select({ title: true }),
  }),
})
```

   Manter `from().graph()` para travessias de topo; adicionar `db.lookup` (mapa de adjacência já
   existe em `meta.ts`) como introspecção leve.

**Impacto DX.** Trazer o graph para dentro da projeção elimina um segundo fetch e torna a navegação
natural em SurrealDB. **Custo:** médio-alto (tipagem de nós intermediários).

#### S12. Helpers de linha única no thenable (`.val()` / `.at()`) — `only: true` JÁ existe

**Estado atual (correção importante).** `findMany`/`select` **já aceitam `only?: boolean`**
(`types/select.ts:143`), que emite `FROM ONLY` e muda o tipo de `Row[]` para `Row | null`
(`:323`). Ou seja, o equivalente ao `.only()` do surqlize já existe — só não é um modificador
encadeável. O que falta são os atalhos *client-side* `.val()`/`.at()` e uma documentação que deixe
claro que `findOne` é alias de `findFirst` (nenhum dos dois garante unicidade; só `findUnique` garante).

**O que os outros fazem.** Surqlize: `.only()` muda o SQL **e** o tipo; `.val()`/`.at()` extraem do
array sem mudar o SQL. better-drizzle: `findUnique` + `.throw()`.

**Proposta.** Não criar um segundo `only()`. Apenas:

```ts
const row = await client.users.findMany({ where: { email }, only: true }) // ✅ já funciona
const first = await client.users.findMany().val()  // Row | undefined (client-side) — NOVO
const nth   = await client.users.findMany().at(2)  // NOVO
```

   E documentar a regra de ouro: *quer unicidade garantida pelo schema? `findUnique`. quer `ONLY`
   com filtro arbitrário? `only: true`. quer só o primeiro elemento do array? `.val()`.*

**Impacto DX.** Elimina a confusão entre três nomes parecidos sem duplicar um recurso existente.
**Custo:** muito baixo (helpers puros sobre o thenable; acrescentar a `OrmSurface` se virarem membro).

### P2 — polimento e disciplina

#### S13. Nomenclatura: consolidar `patch` e mapear operadores

- `patch({ where, patches })` e `update({ where, mode: "patch", data/patches })` são dois caminhos
  para a mesma coisa. Manter `patch` como atalho, mas documentar equivalência e depreciação futura.
- `findOne` é alias de `findFirst` (como em better-drizzle) — aceitável, mas o README deve dizer
  explicitamente que **nenhum dos dois garante unicidade**; só `findUnique` garante (com S3, no tipo).
- Publicar um mapa de operadores: `equals` (nosso) ↔ `eq` (Drizzle/Surqlize), `containsAny` ↔
  `some`, `eqInsensitive` ↔ `mode: 'insensitive'`, `_count` (nosso/Prisma) ↔ `count`
  (better-drizzle). O `orm-syntax-map.md` já é o lugar natural.

#### S14. Benchmarks leves de paridade após o slimming

O ROADMAP removeu gates pesados (coverage/MCDC/mutation/type-bench/parity/e2e/live). Sem nenhum
número, afirmações de performance e AOT ficam impossíveis de defender — better-drizzle e surqlize
publicam os seus. Sugestão: um script `bench:orm` opcional (build-time + um punhado de sondas live),
com tabela pequena no README, fora do gate obrigatório.

#### S15. `orderBy` em forma de mapa

Surqlize aceita `orderBy({ age: "desc", name: { last: "asc" } })` **e** a forma encadeada; hoje só
aceitamos array de objetos. Aceitar o mapa é pura conveniência e não muda SQL.

#### S16. Confirmar e documentar paridade KNN / busca textual

Temos `near` em `GeometryFilter` (`types/where.ts:130-136`) e `fn.search.rrf`, `matchesFullText`.
Surqlize expõe `knn()` com métrica/`ef` e `vector::distance::knn()` no `return`. Sugestão: garantir
que `near: { k, vector, distance: "COSINE" }` compila com binds seguros e documentar o score no
projeto — mais barato que criar nova API.

#### S17. Contexto de erro mais rico e previsível

`OrmError` já tem códigos estáveis e helpers `is*`. Alinhar com o que melhor-drizzle/Surqlize
oferecem: todo erro de validação/compilação deve carregar `table`, `field`/`path`, `operation` e
`details.issues` tipados; `normalizeError` já faz parte do trabalho. Adicionar uma tabela de códigos
no README (hoje só está implícita no `ORM-COVERAGE.md`).

#### S18. Fechar os pequenos `[ ]` da matriz de cobertura

A verificação encontrou lacunas marcadas como não implementadas em `ORM-COVERAGE.md` que valem
decisão explícita (implementar ou documentar como fora de escopo):

- `having` em `aggregate` (surqlize e SQL puro cobrem; hoje só `where` + `groupBy`);
- `upsertDeltaMany` (o `upsertDelta` atômico é uma vantagem nossa, mas só para uma linha);
- `upsert.mode: "patch"` (temos `patch()` separado — ver S13);
- filtro por elemento em `aggregate({ split })` (filtrar os elementos do array antes de agregar);
- **includes aninhados com projeção** — hoje `[~]`: só `include: { x: true }` aninhado funciona;
  `include: { x: { select: {...}, include: {...} } }` não. better-drizzle e surqlize cobrem
  arbitrariamente fundo; este é o item mais visível para quem vem de `include` do Prisma.

**Proposta.** Priorizar o último item (nested projected include); para os quatro primeiros, escolher
"implementar" ou "fora de escopo, usar `$raw`" e registrar a decisão na mesma matriz — buraco sem
explicação é pior que limitação documentada.

**Impacto DX.** Remove a única assimetria séria entre nosso `include` e o de better-drizzle/Prisma.
**Custo:** baixo o último, médio os demais.

---

## 6. O que **não** copiar

Análise profunda também é saber recusar influência:

1. **Schema language separado / codegen (Prisma).** Quebra a promessa "schema é TypeScript" e o
   pipeline AOT. O `s.*` já cobre DDL + tipos + validação.
2. **Fluent query builder completo estilo Drizzle/Surqlize como substituto.** Duplicaria o
   compilador e criaria duas semânticas de `where`. A sugestão S4 é um *adapter* de callbacks para a
   IR existente — não uma segunda implementação.
3. **Pool de conexões no ORM.** Surqlize acerta ao delegar pool/reconnect ao SDK; nós já fazemos
   BYO. Manter.
4. **Store reativo com 4 bindings de framework.** É um produto inteiro (write-ahead local, merge
   otimista, IndexedDB, hidratação SSR) que conflita com o slimming do M20. Só reconsiderar se
   houver demanda explícita — e, se houver, começar por `subscribe` + `getSnapshot` sem frameworks.
5. **Fingir row locks (`SELECT ... FOR UPDATE`).** SurrealDB não tem o equivalente; melhor-drizzle
   até falha rápido no SQLite em vez de silent-drop. Aqui devemos continuar usando transações
   otimistas e reportar `isolation` como unsupported (já feito em `transaction.ts:167-169`).
6. **`_count` → `count` rename do better-drizzle.** Nosso `_count` já segue Prisma e está documentado;
   renomear só criaria churn sem ganho.
7. **Dependência zero como bandeira.** better-drizzle consegue zero deps porque não gera DDL nem
   decodifica tipos SurrealDB. Nós dependemos do SDK e do Zod por necessidade real (`instanceof`,
   codecs). Esconder isso seria desonesto; documentar o porquê é melhor.

---

## 7. Plano de implementação sugerido

| Ordem | Item | Tipo | Esforço | Saída |
|-------|------|------|---------|-------|
| 1 | S5 + S1-etapa-1 | docs | 1 dia | docs verdadeiras; CHANGELOG; ROADMAP atualizado |
| 2 | S2 | feature | 2-3 dias | `param()` + `.prepare()`; teste unit + type assertion |
| 3 | S6 + S12 | feature | 2 dias | `client.batch()`; `.val()`/`.at()` (não recriar `only: true`) |
| 4 | S3 | types | 2-3 dias | alvo único em compile-time; overload de escape |
| 5 | S4 | feature | 3-5 dias | callbacks em `where`/`select`/`orderBy` + paridade de SQL |
| 6 | S7 + S8 | feature | 3-5 dias | signal/retry por query; `safeParse` com modos |
| 7 | S9 + S10 + S13 | docs/types | 2 dias | `fn`/`api` declarativos; llms.txt; skill; mapa de operadores |
| 8 | S11 + S16 + S18 | feature | 5+ dias | graph em projeção; KNN documentado; includes aninhados |
| 9 | S1-etapa-2 | feature | milestone | live queries tipadas (se decidido) |

**Gates para cada entrega:** `bun check` + `bun test` + `bun lint` + `bun run knip` (raiz), conforme
`AGENTS.md`. Testes novos devem ser *comportamentais* (SQL gerado + resultado), não acoplados a
helpers privados — lição do cambio de testes no CHANGELOG Unreleased.

**Atualizações de docs obrigatórias na implementação (AGENTS.md):**

- `ROADMAP.md` — nova sub-item sob M19/M20 (ou M21 para live).
- `CHANGELOG.md` — entrada **Unreleased** (Added/Changed) para cada item user-visible.
- `docs/orm-syntax-map.md` — só se o SQL emitido mudar (S4/S11/S1).
- `docs/ORM-COVERAGE.md` — matriz de superfície (todos os itens).
- `README.md` — exemplos que compilem contra a API final + `examples/orm/*` e os manifests.
- `docs/engine/*`, `MULTI-CONNECTION.md`, `AGENTS.md` — apenas se a superfície que descrevem mudar.

---

## 8. Riscos e trade-offs gerais

- **AOT primeiro.** Qualquer callback novo (S4/S11) precisa ser executado no compilation do query,
  não em runtime por linha; caso contrário perdemos M20.
- **Superfície vs. clareza.** Cada sugestão adiciona nomes. A regra adotada aqui é: *só adicionar
  quando remove glue ou elimina uma classe de erro*; caso contrário, documentar (S13).
- **Tipos profundos.** S3 e S4 mexem no ponto mais sensível do projeto (`types/*`). Exigem testes
  de assertion e verificação de performance do compilador TS (removemos o type-bench; pelo menos
  medir `bun check` antes/depois).
- **Live queries (S1) é a única sugestão que pode virar um produto dentro do produto.** Deve ser
  decidida explicitamente, com milestone próprio — não "acidentalmente" reintroduzida por docs.
- **Verificação sem gates pesados.** S14 propõe apenas um script opcional; não restaurar MC/DC,
  mutation ou type-bench sem um motivo novo.

---

## 9. Apêndice — equivalências rápidas (para o guia "comparado com")

| Quero… | better-drizzle / Prisma | Surqlize | better-schemic hoje |
|--------|-------------------------|----------|---------------------|
| Listar com filtro | `findMany({ where: { active: true } })` | `select("user").where(u => u.active.eq(true))` | `findMany({ where: { active: true } })` |
| Filtro por relação | `posts: { some: { published: true } }` | `u.out("authored").len().gt(0)` | `posts: { some: { published: true } }` |
| Um registro, ou erro | `findUnique(...).throw()` | `.only()` | `findUnique({ where: { id } }).throw()` |
| Contar / existir | `count()` / `exists()` | `count(user)` / `.len()` | `count()` / `exists()` |
| Página + metadados | `paginate({ page, perPage })` | `.start().limit()` | `paginate({ limit, start })` |
| Upsert seguro | `upsert({ where, create, update })` | `upsert(...).set()` | `upsert({ where, data, onMissing })` (strict) |
| Antes/depois atômico | — | — | `upsertDelta()` |
| Incrementar | `{ increment: 1 }` | `{ "+=": 1 }` | `{ increment: 1 }` (+ `when`/`else`) |
| Inserir em lote | `createMany`/`upsertMany` | `insert([...]).onDuplicate()` | `insertMany`/`upsertMany`/`createMany` |
| Ver SQL sem executar | `.explain()` (servidor) | `__display` | `.toSQL()` + `$sql` (servidor-free) / `.explain()` |
| Transação | `client.transaction(tx => ...)` | `db.transaction(async tx => ...)` | `client.transaction(tx => ...)` |
| Vários statements atômicos | — | `db.batch(a, b, c)` | `client.batch(...)` **(S6)** |
| Prepared statement | `param()` + `.prepare()` | builder reusável | `surql.$` + `.toSQL()`; façade **(S2)** |
| Real-time | — | `db.live(...).subscribe()` | **(S1 — decidir)** |
| Validar corpo externo | plugin `zod` / `$zod` | `table.safeParse(body)` | codec no write + **(S8)** |
| Função do banco | — | `fn()` + `db.run()` | `defineFunction` + `client.fn.call` **(S9)** |

---

**Conclusão:** o ORM já tem o "músculo" (compilador, IR, codecs, índices, AOT, transações). O que
falta é **acabamento de superfície**: prepared statements, callbacks tipados, alvo único no tipo,
batch, validação na borda e — sobretudo — **decidir o destino do real-time e parar de documentar
recursos que não existem**. Feitas as sugestões P0, a API passa a competir em igualdade com
better-drizzle em DX e com surqlize em SurrealDB-natividade, sem abrir mão das vantagens que já
temos. (Nota de precisão: `only: true` e os prepared *internos* já existem — S2 e S12 propõem
superfície pública, não funcionalidade nova do zero.)
