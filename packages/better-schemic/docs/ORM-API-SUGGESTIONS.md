# Propostas de API para o ORM — versão resumida

> **Status:** todas as 16 propostas abaixo foram implementadas e testadas (`bun check`, `bun test`,
> `bun lint`, `bun run knip` verdes). Nada de live queries ou store reativo entrou neste escopo.
> Cobertura: `ORM-COVERAGE.md` §15; SurrealQL validado: `orm-syntax-map.md` §13.
>
> Apenas as propostas, com código de demonstração.
> A análise comparativa completa (Drizzle, better-drizzle, Surqlize) está em `ORM-API-REVIEW.md`.
> Os exemplos abaixo mostram o **shape proposto**; o que já existe está marcado como `hoje`.

---

## 1. Prepared statements tipados — `param()` + `.prepare()` + `.execute()`

```ts
import { param } from "better-schemic/orm"            // 🆕

const byEmail = client.users
  .findUnique({ where: { email: param<string>("email") } })
  .prepare("users.by-email")                          // 🆕 compila uma vez

const user = await byEmail.execute({ email: "a@b.dev" })   // Row | null
await byEmail.execute({ email: 123 })                      // ❌ erro de tipo
```

Também aceitar `surql.$.email.as<string>()` como parâmetro (já existe em `pure.ts`).
Reaproveitar `.toSQL()` / `$sql` — nenhum compilador novo.

---

## 2. Callbacks tipados em `where` / `select` / `orderBy`

```ts
await client.users.findMany({
  where: (u) => u.age.gte(18).and(u.tags.containsAny(["db", "graph"])),
  select: (u) => ({ id: u.id, name: u.name, upper: u.name.uppercase() }),
  orderBy: (u) => u.age.desc(),
})
```

`hoje`: só a forma objeto (`where: { age: { gte: 18 } }`).
O callback é executado **na compilação** com `FieldRef`/`fragOf` (já usado no graph) e gera a mesma
IR — objeto e callback produzem SQL idêntico.

---

## 3. Alvo único de `findUnique` / `update` / `delete` no tipo

```ts
await client.users.findUnique({ where: { email: "a@b.dev" } })  // ✅ índice UNIQUE
await client.accounts.findUnique({
  where: { tenant: "acme", email: "a@b.dev" },                  // ✅ UNIQUE composto
})
await client.users.findUnique({ where: { age: 30 } })           // ❌ erro de compilação
```

`hoje`: erro runtime `UniqueTargetRequired`. Usar o `SchemaIndex` (já tem `uniqueFields`/`multiUnique`).
Manter checagem em runtime para `repository(name)`/schemaless.

---

## 4. Helpers de linha única: `.val()` / `.at()`

```ts
const row = await client.users.findMany({ where: { email }, only: true }) // ✅ já existe
const first = await client.users.findMany().val()   // 🆕 Row | undefined
const nth   = await client.users.findMany().at(2)   // 🆕 Row | undefined
```

Não criar `.only()` — `only: true` já muda o SQL para `FROM ONLY` e o tipo para `Row | null`.
`findOne` continua sendo alias de `findFirst`; só `findUnique` garante unicidade.

---

## 5. `client.batch()` — várias queries, uma rodada atômica

```ts
const [user, post, total] = await client.batch(
  client.users.create({ data: { name: "A", email: "a@b.dev" } }),
  client.posts.create({ data: { title: "Hi", author: "a@b.dev" } }),
  client.users.count({ where: { active: true } }),
).retry({ attempts: 3 })                              // 🆕
```

`hoje`: só `*Many` por operação. Falhar rápido se chamado dentro de `client.transaction`.

---

## 6. `signal` / `requestTimeout` / `retry` por query + `withSignal`

```ts
const rows = await client.users
  .findMany({ where: { active: true } })
  .signal(req.signal)                                  // 🆕
  .requestTimeout(5_000)                               // 🆕
  .retry({ attempts: 2 })                              // 🆕

const scoped = client.withSignal(req.signal)           // 🆕 todas as operações
```

Avisar na docs: abortar = parar de esperar; um write já enviado pode ter sido aplicado.

---

## 7. Validação na borda: `safeParse()` / `parse()` com modos

```ts
const parsed = client.users.safeParse(body, { mode: "create" })   // 🆕
if (!parsed.success) return respond(400, parsed.error.issues)     // todas as issues

await client.users.create({ data: parsed.data })
await client.users.insertMany({ data: trusted, validated: false }) // 🆕 opt-out
```

`hoje`: codec valida writes e `normalizeError` lê `issues`, mas não há API de parse nem modos
`create`/`update`/`row`. Usar `better-schemic/aot` para manter barato.

---

## 8. `fn` / `api` declarativos

```ts
const greet = defineFn("greet", [s.string()], s.string())   // 🆕 descritor tipado
await client.fn.call(greet, ["world"])                      // string, sem genérico manual

const echo = defineApi("/echo", {                          // 🆕
  post: { request: s.object({ text: s.string() }), response: s.object({ text: s.string() }) },
})
const res = await client.api(echo).post({ text: "hi" })     // request/response tipados
```

`hoje`: `defineFunction` na autoria + `fn.call`/`api.get` com genérico manual.

---

## 9. Grafo dentro de projeções

```ts
await client.users.findMany({
  select: (u) => ({
    name: u.name,
    posts: u.graph((g) => g.out(Authored).out(Post))         // 🆕
      .select({ title: true }),
  }),
})
```

`hoje`: só `delegate.from(anchor).graph(...)`. Manter esse caminho para travessias de topo.
Acrescentar `client.lookup` com o mapa de adjacência já calculado em `meta.ts`.

---

## 10. Includes aninhados com projeção

```ts
await client.users.findMany({
  include: {
    posts: {
      select: { id: true, title: true },                    // 🆕
      include: { comments: { select: { body: true } } },     // 🆕
    },
    _count: { select: { posts: true } },
  },
})
```

`hoje`: `[~]` — só `include: { posts: true }` aninhado funciona.

---

## 11. `orderBy` em forma de mapa

```ts
await client.users.findMany({
  orderBy: { age: "desc", name: { last: "asc" } },          // 🆕
})
```

`hoje`: só `orderBy: [{ age: "desc" }]`. Mesmo SQL.

---

## 12. KNN / busca textual documentada e tipada

```ts
const docs = await client.documents.findMany({
  where: { embedding: { near: { k: 5, vector, distance: "COSINE" } } }, // ✅ já existe
  select: (d) => ({ title: d.title, score: fn.vector.distanceKnn(d) }), // 🆕 score tipado
})
```

Confirmar binds seguros e documentar o score no `orm-syntax-map.md` — nova API não é necessária.

---

## 13. Busca híbrida pronta — BM25 + ANN + fuzzy → RRF (ou linear)

`fn.search.rrf`, `matchesFullText` e `near` já existem; o que falta é o **orquestrador**. Hoje cada
app repete `LET $vs`, `LET $ft`, `search::rrf([...])` com `surqlWith` e uma allowlist derivada do zod.
A proposta move isso para a biblioteca, com a allowlist vinda do próprio `TableDef`.

Schema (já suportado pela autoria):

```ts
const Person = table("person", {
  name: s.string().$fulltext({ analyzer: asciiLower, bm25: [1.2, 0.75], highlights: true }),
  embedding: s.array(s.number()).$hnsw({ dimension: 1536, dist: "cosine" }),
})

const jw = defineFunction("jw", { a: s.string().optional(), b: s.string().optional() })
  .body(surql`RETURN string::similarity::jaro_winkler(
    search::analyze("filter_lowercase_ascii", $a ?? "")[0] ?? "",
    search::analyze("filter_lowercase_ascii", $b ?? "")[0] ?? ""
  )`)
```

**Proposta A — declarar uma vez, reutilizar (prepared/AOT-friendly):**

```ts
const searchPeople = defineSearch(Person, {
  select: ["id", "name", "createdAt"],       // chave inválida = erro de tipo (allowlist do schema)
  sources: {
    bm25:  { field: "name", ref: 1, limit: 20 },
    ann:   { field: "embedding", k: 20, ef: 100 },
    fuzzy: { fn: jw, field: "name", min: 0.7, limit: 20 },
  },
  fuse: { method: "rrf", k: 60, limit: 20 },
  // ou: { method: "linear", weights: [2, 1, 1], norm: "minmax", limit: 20 }
})

const rows = await searchPeople(client, {
  query: "Ada Lovelace",        // → $query (bind)
  embedding: await embed(term), // → $qvec  (bind)
  limit: 20,                    // clamp 1..MAX
})
// rows[0]: { id, name, createdAt, rrf_score, bm25_score, ann_distance, fuzzy_score }
```

**Proposta B — açúcar no delegate, gerado pela mesma declaração:**

```ts
const rows = await client.person.search({
  query,
  embedding,
  limit: 20,
  select: { id: true, name: true },
})
```

SurrealQL emitido (identificadores vêm do schema; **todos** os valores são binds):

```surql
LET $bm25 = SELECT id, name, createdAt, search::score(1) AS bm25_score
  FROM person WHERE name @1@ $query ORDER BY bm25_score DESC LIMIT $limit;
LET $ann = SELECT id, name, createdAt, vector::distance::knn() AS ann_distance
  FROM person WHERE embedding <|$k,$ef|> $qvec;
LET $fuzzy = SELECT id, name, createdAt, fn::jw(name, $query) AS fuzzy_score
  FROM person WHERE fn::jw(name, $query) >= $minSimilarity
  ORDER BY fuzzy_score DESC LIMIT $limit;
search::rrf([$bm25, $ann, $fuzzy], $limit, $rrfK);
```

Regras de DX (o que o helper resolve que o código manual não resolve):

- `k`/`ef` e `ref` são inteiros validados em compile-time; `limit` é cravado entre 1 e o máximo;
  `min`/`k` têm defaults. Nenhum input vira identificador de SQL — mesma regra anti-injeção do exemplo.
- `select` é tipado contra `App<TD>`: não precisa de `outputSchema.shape` externo; linhas voltam
  **decodificadas** (RecordId/Date/money) e projetadas exatamente nas chaves pedidas.
- N fontes, mesma tabela; `search::rrf` ordena por posição (não normaliza scores), `search::linear`
  aceita pesos + `minmax`/`zscore` e lê `distance`/`ft_score`/`score` — os dois modos na mesma API.
- `search::score(n)` exige índice FULLTEXT/BM25 e `@n@`; `KNN` exige HNSW. O helper valida a
  presença dos índices no `SchemaIndex` e falha com erro de compile antes de mandar a query.
- Catálogo `fn.ts`: adicionar `search::linear`, `search::analyze` e `vector::distance::knn`
  (hoje só `rrf`/`score`/`highlight`/`offsets` existem).

---

## 14. Pequenos buracos da matriz

```ts
await client.carts.aggregate({
  split: "lines",
  where: { active: true },
  having: { total: { gt: 100 } },                          // 🆕
  select: { name: "name", total: { sum: "lines[*].quantity" } },
})

await client.users.upsertDeltaMany({ data: rows })         // 🆕
await client.users.upsert({ where: { id }, mode: "patch", patches }) // 🆕 (ou só `patch()`)
```

Itens marcados como `[ ]` em `ORM-COVERAGE.md`: `having`, `upsertDeltaMany`,
`upsert.mode: "patch"` e filtro por elemento em `aggregate({ split })`.

---

## 15. Erros com contexto tipado

```ts
try {
  await client.users.create({ data })
} catch (error) {
  if (isValidationError(error)) {
    error.issues   // 🆕 { path, expected, received, message }[]
    error.table    // "user"
    error.field    // "email"
  }
}
```

`OrmError` já tem códigos estáveis e helpers `is*`; falta padronizar `issues`, `table`, `field` e
`operation` em todo erro de validação/compilação, com tabela de códigos no README.

---

## 16. Nomenclatura

```ts
await client.users.patch({ where: { id }, patches })       // ✅ atalho
await client.users.update({ where: { id }, mode: "patch", patches }) // ✅ equivalente
```

Documentar a equivalência (e eventual depreciação de `patch`) e publicar o mapa de operadores:
`equals` ↔ `eq`, `containsAny` ↔ `some`, `eqInsensitive` ↔ `mode: 'insensitive'`, `_count` ↔ `count`.

---

**Nota AOT:** todo membro novo de `Client`/delegate precisa ser **declarado na classe e atribuído no
construtor**, entrar em `OrmSurface` e no gerador `sc generate:orm`; callbacks devem rodar no compile
(sem `await`), sem alocar nada quando não há hooks/plugins. Gate: `bun check` + `bun test` +
`bun lint` + `bun run knip`.
