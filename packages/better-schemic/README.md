# better-schemic

Schema-as-code for [SurrealDB](https://surrealdb.com) — author your database schema in TypeScript
and generate SurrealQL DDL, types, and migrations from that one definition.

- Define tables and relations with `s.*`, a drop-in for [Zod](https://zod.dev)'s `z.*`.
- Generate `DEFINE TABLE` / `DEFINE FIELD` DDL, run reviewable migrations, and introspect a live database back into TypeScript.
- Read and write rows as typed values via codecs (`datetime` ⇄ `Date`, `uuid`, record links, …).
- One package: the authoring surface, the DDL/diff/migration engine and the `better-schemic` / `sc` CLI.

## Install

```bash
bun add better-schemic
```

That is the whole install. Zod and the SurrealDB SDK are **dependencies** of this package (not
peers), so there is exactly one copy of each — `s.*` extends Zod's builders, and a second Zod in
your app would break `instanceof` checks inside Zod. If you need raw Zod, import it from here so
you get the same copy: `import { z } from "better-schemic"`.

`@surrealdb/node` is an optional peer (the embedded in-memory engine `better-schemic check` can
replay into — `npm i -D @surrealdb/node`).

## Subpaths

| Import                      | What you get                                                                 |
| --------------------------- | ---------------------------------------------------------------------------- |
| `better-schemic`            | the authoring surface — `s.*`, `define*`, the `surql` tag (side-effect-free) |
| `better-schemic/connection` | `surrealConnection` — the config factory                                     |
| `better-schemic/config`     | `defineConfig` + `surrealConnection` — the project config                    |
| `better-schemic/orm`        | the repository-style ORM client                                              |
| `better-schemic/query`      | fragments & procedural SurrealQL                                             |
| `better-schemic/plugins/*`  | the authoring + runtime plugins (incl. `plugins/policy`)                     |
| `better-schemic/logger`     | the query logger                                                             |
| `better-schemic/otel`       | OpenTelemetry tracing (`createOtelLogger`)                                   |
| `better-schemic/driver`     | the engine entry (CLI/engine-only — pulls in the DDL emitter)                |
| `better-schemic/aot`        | zod-compiler bridge — field unwrapping + identity-preserving compile markers  |
| `better-schemic/plugin`     | the Bun build plugin (`betterSchemic()`) that AOT-compiles plain Zod schemas   |
| `better-schemic/zod`        | the same Zod instance (`z`, `config`, `ZodRealError`, `core`) for generated code |
| `better-schemic/zod/core`   | `zod/v4/core` re-export — keeps generated helpers on one Zod copy              |

## Quick start

Scaffold a project (`sc` is the short alias for `better-schemic`):

```bash
sc init
```

`init` writes a `better-schemic.config.ts`, a sample `user` schema, a seed stub, and
`.env.example`. The sample schema:

```ts
// database/schema/tables/user.ts
import { table, s, surql } from "better-schemic";

export const User = table("user", {
  name: s.string().$assert(surql`string::len($value) > 0`),
  email: s.email().$unique(),
  createdAt: s.datetime().$default(surql`time::now()`).$readonly(),
}).schemafull();
```

…which generates this SurrealQL DDL (the `id` field is provided automatically):

```surql
DEFINE TABLE user TYPE NORMAL SCHEMAFULL;
DEFINE FIELD name ON TABLE user TYPE string ASSERT string::len($value) > 0;
DEFINE FIELD email ON TABLE user TYPE string ASSERT string::is_email($value);
DEFINE INDEX user_email_idx ON TABLE user FIELDS email UNIQUE;
DEFINE FIELD createdAt ON TABLE user TYPE datetime DEFAULT time::now() READONLY;
```

`$value` computes/coerces on write and is **create-optional by default** (`time::now()`, a total
derived from other fields). An expression that reads `$value` declares its intent — `{ optional:
false }` for a transform that requires client input, `{ optional: true }` when the DB may compute
it without input. A parent mapping can mark the nested keys it fills as optional PER ITEM:

```ts
export const Order = table("order", {
  products: s
    .array(
      s.object({
        product: s.string(),
        quantity: s.int(),
        sellingPriceAtOrder: s.number(),
      }),
    )
    .$value(
      surql`$value.map(|$p| { RETURN { product: $p.product, quantity: $p.quantity, sellingPriceAtOrder: 1 } })`,
      { optional: true, computes: ["sellingPriceAtOrder"] },
    ),
});
```

The connection lives in `better-schemic.config.ts` — a named connection from the
`surrealConnection` factory (no `driver:` string to keep in sync):

```ts
import { defineConfig, surrealConnection } from "better-schemic/config";

export default defineConfig({
  connections: {
    default: surrealConnection({
      schema: "./database/schema",
      url: process.env.SURREAL_URL ?? "ws://127.0.0.1:8000/rpc",
      namespace: process.env.SURREAL_NAMESPACE ?? "app",
      database: process.env.SURREAL_DATABASE ?? "app",
      username: process.env.SURREAL_USER,
      password: process.env.SURREAL_PASS,
      authLevel: "root", // "root" | "namespace" | "database"
    }),
  },
});
```

Then drive it from the CLI:

```bash
sc diff        # preview changes vs the last snapshot   (--ts for a TypeScript view)
sc gen         # write a migration for the pending change
sc migrate     # apply pending migrations
sc seed        # run database/seed.ts against a connection
sc status      # show applied vs pending migrations
sc pull        # introspect a live database back into TypeScript
```

## Reading & writing rows

A table definition carries codecs that bridge your app values and the database
wire format. `decode` turns a returned row into typed values (a `datetime`
becomes a `Date`, a `uuid` a string, record links resolve); `encode` and
`encodePartial` build the payloads you write back.

## The `/orm` client

The repository-style ORM lives at `better-schemic/orm`. Declare the
schema once with `schema` and wrap an existing (BYO) or managed connection:

```ts
import { table, s } from "better-schemic";
import { orm, createOrm, schema: schemaDef } from "better-schemic/orm";

const User = table("user", {
  name: s.string(),
  email: s.string(),
  age: s.int(),
  tags: s.array(s.string()),
}).index("user_email", ["email"], { unique: true });

// A cart whose lines are the rows the UNWIND+GROUP aggregate below walks.
const Line = table("line", { label: s.string(), quantity: s.int() });
const Cart = table("cart", {
  name: s.string(),
  lines: s.array(s.recordId(() => Line)),
});
// Multi-tenant: `email` is unique only WITHIN a tenant, so the index is the pair.
const Account = table("account", {
  tenant: s.string(),
  email: s.string(),
  name: s.string(),
}).index("account_tenant_email", ["tenant", "email"], { unique: true });

export const schemaDef = schema({
  users: User,
  carts: Cart,
  lines: Line,
  accounts: Account,
  audit: "audit_log",
});

const client = orm(existingSurreal, { schema: schemaDef });     // BYO: close() is a no-op
// or: const client = await createOrm({ url, namespace, database, auth, schema: schemaDef });

// Reads (M1) — one round-trip, decoded to app values (Date/RecordId/…):
const adults = await client.users.findMany({
  where: { age: { gte: 18 }, tags: { containsAny: ["db", "graph"] } },
  select: { id: true, name: true },
  orderBy: [{ age: "desc" }],
  limit: 20,
});

const user = await client.users.findUnique({ where: { email } }).throw();
const total = await client.users.count({ where: { age: { gte: 18 } } });
const byTag = await client.users.aggregate({
  select: { tags: "tags", _count: true, avgAge: { avg: "age" } },
  groupBy: ["tags"],                      // the alias OR the path — both are valid group keys
});
// `math::*` only aggregates NUMBERS and answers 0/null/{}/silently for anything else, so the
// operand is checked against the schema: a wrong path is a compile error, not a R$ 0,00 report.
// Aggregating PER ELEMENT of an array is `split` (UNWIND in a subquery + GROUP outside):
const perUser = await client.carts.aggregate({
  split: "lines",
  select: { name: "name", total: { sum: "lines[*].quantity" } },
  groupBy: ["name"],                      // where filters the PARENT rows
});
const page = await client.users.paginate({ orderBy: [{ id: "asc" }], limit: 20, start: 0 });
const next = await client.users.cursor({
  select: { name: true },                      // keyset fields ride reserved `_keyset_<n>` aliases
  orderBy: [{ age: "desc" }, { id: "asc" }],   // the LAST field must be unique — a type error now
  limit: 20,                                   // (`id`, or a field with a single-field UNIQUE index)
  after: { age: 30, id: "user:42" },
});
// Cursor values carry the STORED value (`s.datetime()` round-trips a `DateTime` with nanoseconds;
// `id` a `RecordId`) — never the codec-decoded app value, so `after`/`before` never lose precision.

// Writes (M2) — validated by the codec, one round-trip, decoded rows back:
const created = await client.users.create({
  data: { name: "Aeon", email: "aeon@x.dev", age: 30, tags: ["db"] },
});
const inserted = await client.users.insertMany({
  data: externalUsers,                          // ids in the payload
  onDuplicate: "update",                        // INSERT … ON DUPLICATE KEY UPDATE
});
const updated = await client.users
  .update({ where: { id: created.id }, data: { age: 31 } })   // never creates
  .throw();
const patched = await client.users.patch({
  where: { id: created.id },
  patches: [{ op: "replace", path: "/age", value: 32 }],
});
const upserted = await client.users.upsert({
  where: { email: "aeon@x.dev" },               // id, a UNIQUE index (single field, or the fields
  data: { email: "aeon@x.dev", age: 33 },       // of a COMPOSITE one) — or infer from `data.id`
  onMissing: "create",                          // STRICT by default: a miss rejects ResultNotFound
});
// The multi-tenant shape: `email` is unique only WITHIN a tenant, so the `[tenant, email]` index IS
// the unique key — pass every field of the group (a partial `where` would match many rows):
const tenantUpserted = await client.accounts.upsert({
  where: { tenant: "acme", email: "aeon@x.dev" },
  data: { name: "Aeon" },
});
const saved = await client.users.upsert({
  data: { id: created.id, age: 33 },            // `data.id` infers the target — strict UPDATE ONLY
});
const fresh = await client.users.upsert({
  data: { name: "Nova", email: "nova@x.dev", age: 1, tags: [] }, // no target at all → CREATE
});
const { record, created, before, delta, changed } = await client.users.upsertDelta({
  where: { id: created.id },                    // or a UNIQUE field, or `data.id`, or omitted to create
  data: { age: 34 },
  onMissing: "create",                          // strict by default here too
});
// ONE statement, `RETURN VALUE { before, after }` — no read-then-write race. On a create
// `created: true` and `before`/`delta` are null; on an update `delta.old`/`delta.new` carry ONLY
// the changed fields as DECODED app values (server-computed for surql expressions), and
// `changed` names them. Both upserts resolve the target the same way (`where` > `data.id` > no
// target = plain create) and are STRICT by default — a targeted miss rejects `ResultNotFound`;
// `onMissing: "create"` (above) restores create-or-update:
const strict = await client.users.upsert({
  where: { id: created.id },
  data: { age: 35 },                            // UPDATE ONLY — never creates, never resolves null
});
void before;
void delta;
void changed;
void strict;
const removed = await client.users.delete({ where: { id: created.id } });

// Write projections + counters — every write accepts the same `select`/`omit` as reads. The
// server carries the projection in its own RETURN clause when it can (`RETURN id, age`,
// `RETURN *, upper`); BEFORE/`delete`/`upsertDelta`/`omit` rows are decoded whole and projected
// client-side (expression entries only exist server-side, so those states reject them). Types
// follow the projection exactly like reads (`{ id: true, age: true }` → `{ id, age }`).
// `{ increment }`/`{ decrement }` adjust a numeric field in ONE read-modify-write — no lost update
// between a client read and write:
const aged = await client.users.update({
  where: { id: created.id },
  data: { age: { increment: 1 } },     // → UPDATE user:… SET age += $p0
  select: { id: true, age: true },     // → … RETURN id, age
});
const previous = await client.users
  .update({
    where: { id: created.id },
    data: { age: { decrement: 2 } },   // → SET age -= $p0
    return: "before",                  // → RETURN BEFORE (projected client-side)
    select: { age: true },
  })
  .throw();
// Array fields have their own markers, each ONE server-side write (so a UNIQUE index over the
// whole array stays correct — the server is what swaps the key):
const tagged = await client.users.update({
  where: { id: created.id },
  data: { tags: { append: "vip" } },   // → SET tags += $p0   (append, NO dedup)
});
const deduped = await client.users.update({
  where: { id: created.id },
  data: { tags: { union: ["vip", "beta"] } },  // → SET tags = array::union(tags, $p0) (dedups)
});
const without = await client.users.update({
  where: { id: created.id },
  data: { tags: { remove: "beta" } },  // → SET tags -= $p0   (removes EVERY occurrence)
});
// Modifiers refine a marker inside the SAME one statement: `when` is a server-side guard, `else`
// is its fallback (default `"keep"` → the current value; `"throw"` aborts the whole statement, so
// `updateMany` writes NO row), and `coalesce` seeds an array that is still NONE:
const guarded = await client.users.update({
  where: { id: created.id },
  data: { age: { increment: 1, when: surql`age < 150`, else: "throw" } },
  // → SET age = IF age < 150 THEN age + $p0 ELSE THROW s"adjustment guard failed on age" END
});
const seeded = await client.users.update({
  where: { id: created.id },
  data: { tags: { union: ["vip"], coalesce: [] } },
  // → SET tags = array::union(tags ?? $p0, $p1)
});
void aged;
void previous;
void tagged;
void deduped;
void without;
void guarded;
void seeded;

// Created ids: every ORM create without an explicit `id` generates a ULID by default
// (`rand::ulid()` — 26 chars, time-sortable). Pick another strategy per table in authoring:
//   table("user", { … }).idStrategy("uuid")   // rand::uuid() — UUID v7
//   table("legacy", { … }).idStrategy("rand") // rand::id() — the server default (20 chars)
// An explicit `id` always wins and singleton tables keep their fixed id. The strategy is
// ORM-only: it emits NO DDL (migrations never diff), raw SQL keeps the server default, and
// `sc pull` cannot recover it. A pinned uuid v4/v6 `id` field is explicit-only: creates without
// an `id` fail at compile time (no strategy can generate that format).

// String ids (M15) — opt a table into BARE app id strings (`01M…`); `RecordId` stays on the wire.
// The emitted DDL is UNCHANGED (`record<…>` — zero migration), and raw `db.query()`, `live` and
// `changes` still return `RecordId`:
//   const Customer = table("customer", { name: s.string(), owner: s.recordId(User) })
//     .stringIds();                                 // or per field: s.recordId(User).stringIds()
//   const row = await client.customers.create({ data: { name: "A", owner: "aeon" } });
//   row.owner;                                      // "aeon" — the bare id, not a RecordId
//   const byOwner = await client.customers.findMany({ where: { owner: "aeon" } });
//   const page = await client.customers.cursor({
//     orderBy: [{ id: "asc" }], limit: 20, after: "01M…",   // bare cursor; nextCursor bare too
//   });
// `stringIds()` covers the id + every record link (nested objects/arrays included); a link to
// MULTIPLE tables throws (a bare string can't name the table on encode). `User.record()` inherits
// the mode and `tenant(User)` follows the principal.

// Edges live on the relation delegate (`relation`):
// const like = await client.likes.relate({ from: "user:1", to: "post:1", data: { score: 5 } });
// await client.likes.unrelate({ from: "user:1", to: "post:1" });

// Relations & graphs (M3) — links (FETCH), edge traversal and `_count`, still ONE round-trip.
// Both examples need a `Post`/`Likes` pair in the schema; uncomment when you have one:
// const posts = await client.posts.findMany({
//   include: {
//     author: { select: { id: true, name: true } },          // FETCH or flat remount
//     likes: { where: { score: { gte: 4 } }, select: { title: true } }, // per-parent subquery
//     _count: { select: { likes: true } },                    // correlated count -> _count.likes
//   },
//   where: { likes: { some: { score: { gte: 4 } } } },        // relational filter
// });
// Typed graph traversal (M19) — multi-hop, single round-trip (see a runnable block below).
// Transactions (M4) — `tx` is a full client bound to the managed transaction:
const from = await client.transaction(async (tx) => {
  const user = await tx.users
    .update({ where: { id: "user:1" }, mode: "set", data: { age: surql`age + 1` }, return: "after" })
    .throw();
  tx.afterCommit(() => mailer.send(user.email));   // outside effects only after the commit
  return user;
});

// Escape hatches & admin (M5) — parameterized by default:
const rows = await client.$raw<User[]>`SELECT * FROM users WHERE email = ${email}`;
const [users, posts] = await client.$query<[User[], Post[]]>`
  SELECT * FROM users LIMIT 10; SELECT * FROM posts LIMIT 10;
`;
// A curried tag carries options into the template form (e.g. under `raw.requireComment`):
// const seeded = await client.$raw({ meta: { comment: "seed" } })`CREATE …`;
const tier = await client.fn.call<string>("fn::customer_tier", [15000]);
// Typed shortcut per `defineFunction` (named args -> positional):
// const tier = await client.fn.customerTier({ total: 15000 });
const articles = await client.api.get<Article[]>("/articles", { query: { limit: 10 } });
const info = await client.info("db");              // INFO FOR DB
const dump = await client.export();
await client.import(dump);

// Multi-tenant scope (M5.3) — `USE NS … DB …;` per operation, no global state:
const tenantA = client.$withContext({ namespace: "tenant_a", database: "app" });
await tenantA.invoices.findMany({ where: { status: "open" } });
await tenantA.invoices.findMany({ context: { database: "analytics" } }); // per-call override
// `api`/`auth`/`export`/`live` are session-bound; fork a scoped session when you need them:
const scoped = await client.$withContext({ namespace: "tenant_a", database: "app", auth: token });

// Diagnostics without executing:
const plan = await client.users.findMany({ where: { age: 18 } }).explain();

// Observation hooks (M6) — logging/tracing around every operation, never mutating it:
const logged = orm(db, { schema: schemaDef,
  hooks: {
    beforeQuery: ({ table, operation, surql }) => logger.debug({ table, operation, surql }),
    afterQuery: ({ durationMs }) => metrics.timing("db.query", durationMs),
    onError: ({ error }) => logger.error({ err: error }),
  },
});

// Plugins (M6) — mutate operations, add typed args, extend the client/delegates:
import { definePlugin, surql } from "better-schemic/orm";
const softDelete = definePlugin({
  id: "soft-delete",
  config: { column: "deletedAt" },
  operationArgs: { findMany: { deleted: "without" as "with" | "without" | "only" } },
  transform(op) {
    if (op.kind === "delete") { op.kind = "update"; op.data[this.config.column] = surql`time::now()`; }
    else if (op.kind.startsWith("find") && op.args.deleted !== "with") op.where[this.config.column] = { isNone: true };
  },
  extendModel({ model }) {
    return { restore: (args) => model.update({ where: args.where, mode: "set", data: { [this.config.column]: null } }) };
  },
});
// await client.users.findMany({ deleted: "with" });
// await client.users.delete({ where: { id } });   // soft delete
// await client.users.restore({ where: { id } });
```

Official F1 guardrail/validation plugins (M6.3) ship as subpaths:

```ts
import { recommended } from "better-schemic/plugins/rules";
import { zod } from "better-schemic/plugins/zod";
const client = orm(db, {
  schema: schemaDef,
  plugins: [
    recommended({ maxLimit: 100 }), // noRawUnsafe + no unfiltered writes + required/max limit
    zod({ schemas: { user: z.object({ email: z.email() }) } }),
  ],
});
```

Official F2 plugins (M6.4) — timestamps + a reversible soft delete:

```ts
import { timestamps } from "better-schemic/plugins/timestamps";
import { softDelete } from "better-schemic/plugins/soft-delete";

const client = orm(db, {
  schema: schemaDef,
  plugins: [timestamps(), softDelete({ deletedBy: "deletedBy" })],
});
// create/update get `time::now()` stamped automatically (mode "app");
// delete becomes a soft delete and reads hide deleted rows unless `deleted: "with" | "only"`:
await client.users.delete({ where: { id }, meta: { actor: currentUserId } });
const live = await client.users.findMany({}); // deleted rows hidden
const all = await client.users.findMany({ deleted: "with" }); // include them
await client.users.restoreById(id); // clear deletedAt
```

Official F3 plugin (M10) — multi-tenant RLS: a schema PRESET (`tenant()`) plus a runtime plugin
(`tenantRls()`) for privileged sessions, where `$auth`/DDL permissions do not filter:

```ts
import { tenant, tenantRls } from "better-schemic/plugins/tenant";

// Schema: one `.use(tenant(principal, options?))` per table — tenant column + per-op permissions +
// `{table}_protect_<column>` guard event + indexes (zero-diff with the hand-written recipe).
const User = table("user", { name: s.string() });
const Customer = table("customer", {
  name: s.string(),
  deletedAt: s.datetime().optional(), // app-declared tombstone (softDelete: true)
}).use(tenant(User, { softDelete: true }));
const Order = table("order", { total: s.number() }).use(
  tenant(User, { createOnly: true }),
); // append-only: update = NONE

// Runtime: every tenant-tagged table requires a scope BEFORE compiling (fail-closed).
const client = orm(db, {
  schema: schema({ users: User, customers: Customer, orders: Order }),
  plugins: [tenantRls({ tenant: () => ctx.tenantId })],
});
await client.customers.findMany({}); // ✗ TenantRequired (no scope)
await client.customers.$forTenant("user:abc").findMany({}); // ✓ scoped to user:abc
await client.customers.$forTenant("user:abc").create({ data: { name: "A" } }); // tenant injected
await client.customers
  .$forTenant("user:abc")
  .findUnique({ where: { id: "customer:1" } });
// ✓ reads are scoped too (id and single-field UNIQUE targets) — a cross-tenant id resolves null
await client.customers.$withoutPlugins().findMany({}); // explicit admin escape (audited)
```

Official plugin (M14) — create-only (append-only) tables: the `createOnly()` schema PRESET
(`update` locked to `NONE`, optional hard event) plus the `createOnlyGuard()` runtime plugin
(fail-fast for privileged sessions, where the DDL permission does not gate):

```ts
import {
  createOnly,
  createOnlyGuard,
} from "better-schemic/plugins/create-only";

// Schema: PERMISSIONS FOR update NONE + meta.createOnly. `hard: true` also emits an
// `{table}_create_only` event — events run without permission checks, so root/$withoutPlugins/raw
// are blocked too. `timestamps()` sees the marker and never stamps `updatedAt` on this table.
const AuditLog = table("audit_log", {
  action: s.string(),
  createdAt: s.datetime().optional(),
}).use(createOnly({ hard: true }));

const client = orm(db, {
  schema: schema({ auditLogs: AuditLog }),
  plugins: [timestamps(), createOnlyGuard()],
});
await client.auditLogs.create({ data: { action: "login" } }); // createdAt only (no updatedAt)
await client.auditLogs.update({ where: { id }, data: { action: "x" } }); // ✗ CreateOnlyViolation
await client.auditLogs.$withoutPlugins().update({ where: { id }, data: {} }); // ✗ hard event THROWs
// create()/insert({ onDuplicate: "ignore" }) write; delete stays allowed (rows are immutable,
// not tombstones). `createOnlyGuard({ tables: ["audit_log"] })` covers preset-less schemas.
```

### Beautiful query logging (M9)

Enable the built-in logger with one flag — a framed, syntax-highlighted box for every round-trip,
with timing, row counts and (optionally) the `EXPLAIN` plan tree:

```ts
const client = orm(db, { schema: schemaDef, logger: true });
// presets: "pretty" (default) | "compact" | "json" (log shippers) | "silent"
// await client.users.findMany({ where: { age: { gte: 18 } } });
// ╭─ 🔍 findMany · user ─────────────────────────────╮
// │ SELECT * FROM user                               │
// │   WHERE age >= $p0                               │
// │ $p0 = 18                                         │
// ╰─ 2 rows · 12.4ms · #1 · 14:03:22.881 ────────────╯
```

It observes the **executor** (reads, writes, `$raw`, `fn`, admin, changes, live — and `.explain()`
plans), never changing the operation:

```ts
const client = orm(db, {
  schema: schemaDef,
  logger: {
    slowMs: 50, // mark slow queries (also gates `level: "info"`)
    explain: "slow", // auto-EXPLAIN reads >= slowMs ("all" | "analyze" available)
    verbose: true, // preview the first rows
    colors: "auto", // honours NO_COLOR / FORCE_COLOR / TTY
    redact: true, // mask bound values (`$p0 = [redacted]`) for shared/CI logs
  },
});

// .explain() / explain: true render the server plan as an operator tree:
// ╭─ 🔎 EXPLAIN findMany · user ─────────────────────────────────╮
// │ SELECT * FROM user WHERE age >= $p0                          │
// │ plan                                                         │
// │ SelectProject [ctx: Db, projections: *]                      │
// │ └─ TableScan [ctx: Db, table: user, direction: Forward] ⚠ full scan
// ╰─ 0.11ms · #2 ───────────────────────────────────────────────╯
```

Construct one explicitly (or use another preset) via the dedicated subpath, and enable it without
code with `BETTER_SCHEMIC_LOG=1|pretty|json` (`BETTER_SCHEMIC_LOG_LEVEL`, `BETTER_SCHEMIC_LOG_SLOW_MS`):

```ts
import { createQueryLogger } from "better-schemic/logger";
const client = orm(db, {
  schema: schemaDef,
  logger: createQueryLogger({ format: "json" }),
});
```

### OTEL tracing (`better-schemic/otel`)

One OpenTelemetry **client span per executor round-trip** — delegates, `$raw`/`$query`/`$unsafe`,
`fn`, admin, changes, live setup and `.explain()` plans. No plugin and no hook wiring: the OTEL
logger is a `QueryLogger` on the same executor seam as `better-schemic/logger`, so it observes
exactly what runs and nothing else.

```bash
bun add better-schemic @opentelemetry/api
```

```ts
import { createOtelLogger } from "better-schemic/otel";

const client = orm(db, {
  schema: schemaDef,
  logger: createOtelLogger({
    captureQueryText: true, // default; false omits db.query.text entirely
    maxQueryTextLength: 1000, // default
    attributes: { "deployment.environment.name": "production" },
  }),
});
```

Register the SDK once in the app entry. `service.name` is a **resource** attribute, not a span
attribute — the logger never sets it for you:

```ts
import { NodeSDK } from "@opentelemetry/sdk-node";
import { resourceFromAttributes } from "@opentelemetry/resources";

new NodeSDK({
  resource: resourceFromAttributes({ "service.name": "my-app" }),
}).start();
```

Spans use the stable database semantic conventions: `db.system.name` (`surrealdb`),
`db.operation.name` (`SELECT`, `BATCH SELECT`, `EXPLAIN`, …), `db.collection.name`,
`db.namespace` (`namespace|database`), `db.query.text` (opt-out), `db.operation.batch.size`, and
on failure `error.type` + `db.response.status_code`. `error.type` is the error class — the SDK
`kind` (`"Thrown"`, `"Validation"`, `"Internal"`, ...) or the normalized code (`"ParseError"`,
`"ValidationError"`, ...) — never a high-cardinality message; `db.response.status_code` is the raw
SurrealDB code (`-32000`, `ERR_LOCKED`, ...). Binds are **never** captured.

> **PII:** `db.query.text` is the compiled SurrealQL. ORM statements are parameterized (`$p0`), but a
> `$raw`/`$unsafe` statement can contain literals — set `captureQueryText: false` when that matters.

- `enabled: false` keeps the option in place while the executor skips every event (zero overhead).
- It is a normal `logger:` option, so it composes with any custom `QueryLogger`; only one logger can
  be attached per client.
- OTEL does not auto-`EXPLAIN`; an explicit `.explain()` is traced as its own span.

`client.users.$model` is the delegate metadata; `client.repository("user")` looks
up by schema key OR physical name; `client.tables` lists the keys; `client.$sdk`
is the raw `surrealdb` connection (escape hatch).

**Status:** the typed-query arc (M0–M7) is **complete** — reads (M1), writes (M2 —
`create`/`insert`/`update`/`patch`/`upsert`/`delete`/`updateEach` plus `relate`/`unrelate` on edge
delegates), relations/graphs (M3 — `include` links/edges/`_count`, relational `where`
`is`/`isNot`/`some`/`every`/`none`), transactions (M4 — `client.transaction` with retries and
`afterCommit`/`afterRollback`), escape hatches/admin/context (M5 — `$raw`/`$query`/`$unsafe`,
`fn`/`api`/`auth`/`info`/`version`/
`ping`/`export`/`import`, `$withContext` multi-tenant scoping with per-call `context`) and
plugins/hooks (M6 — observation `hooks`, `definePlugin` with transforms/typed `operationArgs`/
`extendClient`/`extendModel`, plus the official plugins `plugins/rules`, `plugins/zod`,
`plugins/timestamps`, `plugins/soft-delete` and `plugins/tenant`). M9 adds the built-in query logger
(`logger: true` / `better-schemic/logger`) with `EXPLAIN` plan rendering, and M14 adds
`plugins/create-only` (append-only tables: preset + runtime guard + optional hard event).

The runtime surface is mapped exhaustively in [`docs/ORM-COVERAGE.md`](docs/ORM-COVERAGE.md), the
live-verified SurrealQL facts live in [`docs/orm-syntax-map.md`](docs/orm-syntax-map.md), the
milestone plan is in [`ROADMAP.md`](../../ROADMAP.md), and the verified examples are in
[`examples/`](examples) (authoring → DDL) and [`examples/orm/`](examples/orm) (delegate call →
runtime SurrealQL). Fragments & procedural SurrealQL (`block()`) stay at
`better-schemic/query`.

## Typed graph traversal (M19)

Multi-hop traversal in a single round-trip, typed against your schema's `relation()` edges:

```ts
const bought = await client.persons
  .from("person:B")
  .graph((g) =>
    g.out(Bought).in(Bought).out(Bought)      // ->bought->product<-bought<-person->bought->product
      .select({ id: true, name: true, price: true })
      .distinct()
  );
```

Per-hop filters, a final `.where`, callback `.select`, recursion, edge steps and `.match`:

```ts
const cheap = await client.persons.from("person:B").graph((g) =>
  g.out(Bought, { where: { createdAt: { gte: lastMonth } } })
    .out(Bought)
    .where((p) => p.price.lt(500))
    .select((p) => ({ id: p.id, name: p.name, price: p.price }))
    .distinct()
);

const deep = await client.persons.from("person:B").graph((g) =>
  g.repeat({ min: 1, max: 3 }, (x) => x.out(Bought)).collect()
);

const viaEdge = await client.persons.from("person:B").graph((g) =>
  g.outEdges(Bought).where((e) => e.createdAt.gte(lastMonth)).node().select({ name: true })
);

// tagged template + .match (union member guard):
const t = await client.persons.from("person:B").traverse`->bought->product`;
const guarded = await client.persons.from("user:A").graph((g) =>
  g.out(Knows).where((r) => r.match(User, (u) => u.name.eq("x")))
);
```

## The ORM in the age of AI / agents

This project does **not** advertise an "AI-native" surface — there is no natural-language→query
layer, MCP integration or GraphQL endpoint. What it does provide is the boring foundation those
things need: a typed, auditable contract an agent cannot silently drift away from, plus first-class
primitives for schema description, dry runs, policies and business semantics.

| What an agent needs | Here |
| --- | --- |
| **Typed, stable contract / single source of truth** — `table`/`s.*` → Zod codecs → DDL, migrations and `sc pull` back to TypeScript | ✅ Plus `describeSchema()` — a JSON-safe descriptor of tables, fields, constraints, relations, functions and plugin tags |
| **Bulk + field selection (no N+1)** — `createMany`/`insertMany`/`updateMany`/`upsertMany`/`deleteMany`/`updateEach`/`relateMany`; `select`/`omit`/`value` + `include`; `paginate`, `cursor`, typed graph traversal | ✅ Nested projected `include` is still partial |
| **Deterministic validation** — Zod `safeEncode` on writes by default, `plugins/zod` for custom schemas, teaching errors instead of silent fallbacks | ✅ |
| **Composable, auditable queries** — typed `where`, `surql`/`fn.expr` fragments, one round-trip per operation, logger/OTEL spans | ✅ Plus server-free `.toSQL()` on reads and `delegate.$sql.<op>()` for write dry runs; `plugins/policy` for declarative deny/scope/require rules |
| **Semantic layer** — `defineMetric`/`defineGlossary`/`lineage()` mapping to the existing `aggregate` surface, plus `defineView`/`$computed` | ✅ Authoring-only: no new DDL, no SQL parsing, no fake lineage. GraphQL and AI integrations remain out of scope |

```ts
import { describeSchema, defineMetric, lineage } from "better-schemic/orm";
import { definePolicy } from "better-schemic/plugins/policy";

// 1. A typed descriptor an agent can read (pure JSON, no DB round-trip).
const description = describeSchema(schemaDef);

// 2. Preview the exact script — no connection, no hooks, no rows.
const plan = client.users.findMany({ where: { age: { gte: 18 } } }).toSQL();
const createScript = client.users.$sql.create({ data: { name: "Aeon", age: 30, active: true } });

// 3. Declarative authorization, on top of the DB's own permissions.
const policy = definePolicy(schemaDef, {
  rules: [
    { tables: ["users"], operations: ["delete"], effect: "deny" },
    { tables: ["users"], effect: "scope", filter: { org: "acme" } },
    { tables: ["users"], effect: "require", require: "actor" },
  ],
});

// 4. Business semantics with declared, validated lineage.
const revenue = defineMetric({
  key: "revenue", from: Order, measure: { op: "sum", field: "amount" },
  dimensions: ["region"],
});
const sources = lineage([revenue], schemaDef);
```

The full mapping — including deliberate non-goals and the exact sections backing each claim — is in
[`docs/ORM-COVERAGE.md` §12](docs/ORM-COVERAGE.md#12-fit-for-agents--ai).

## Bun AOT (compiled binaries)

`bun build --compile --aot` needs object shapes fixed at compile time. Compose schemas with the
fluent builder instead of spreading a generic type parameter inside a helper — the merge happens
inside the library (compiled once), and every shape literal stays concrete at the call site:

```ts
import { s, table } from "better-schemic";
import { tenant } from "better-schemic/plugins/tenant";

const audit = { createdAt: s.datetime().$readonly(), updatedAt: s.datetime() };
const Customer = table("customer", { name: s.string(), tenant_id: s.recordId("user") })
  .extend(audit)
  .extendIf(false, { deletedAt: s.datetime().optional() })
  .use(tenant(User, { softDelete: true }))
  .index("customer_name_uq", ["name"], { unique: true })
  .stringIds()
  .build();
```

`TableBuilder` is an alias of `TableDef` — every existing `table(...)` call site keeps working;
`.build()` is an explicit identity terminal. Presets are idempotent: a column already declared with
the same type (e.g. `tenant_id`) is not a conflict. For helpers over an unresolved shape use
`.useUnchecked(preset)` (skips only the collision check, keeps `Name`/`S`) instead of casting to
`any`.

For the client facade, generate STATIC getters from the schema so the AOT compiler sees them in the
source (the runtime `Object.defineProperty` delegate loop is a slow path):

```sh
sc generate:orm --out src/db/orm.generated.ts --schema src/db/schema.ts \
  --provider-from ./orm-provider --client getOrmClient
```

The file ends with `satisfies OrmSurface<typeof schema>`. Also available:
`createOrmClientFactory({ cache: 'weak' })` (per-connection client cache with `peek`/`dispose`),
`orm(() => conn, { schema })` (lazy connection), `setClientResolver`/`clientRef` (late binding),
`TypedBoundQuery`/`surqlWith` (typed raw binds + result rows), `selectQuery(from, allowlist)` (fixed
row keys from a projection), `s.jsonValue<T>()` (parses JSON into `T`; `s.json<T>()` keeps the legacy
string semantics), and `s.regex(source: string, flags?)`.

## AOT validation with zod-compiler

`sc compile` wires [zod-compiler](https://github.com/gajus/zod-compiler) into the authoring
surface. Every `s.*` field is a wrapper around a Zod schema — the command generates a module that
re-exports each field's underlying schema, lets zod-compiler emit static validators, and writes a
bootstrap module. zod-compiler **mutates the original schema objects in place**, so the SurrealQL
metadata, `.shape`, `instanceof`, `z.toJSONSchema()` and the ORM are untouched — only validation
gets the generated fast path.

```sh
sc compile
# → .better-schemic/aot/schemas.compiled.ts  (generated validators)
# → .better-schemic/schema.aot.ts            (import this instead of your schema module)
```

The generated header imports `config`/`ZodRealError` from `better-schemic/zod` and `zod/v4/core`
from `better-schemic/zod/core` — both re-export the package's own Zod, so the app needs **no direct
`zod` dependency**. Use `generated.zodSpecifier: "zod"` to opt out.

You can declare both generators in the config and drop all CLI flags, the `@ → src` symlink and the
handwritten `// @ts-nocheck` headers:

```ts
export default defineConfig({
  connections: { /* … */ },
  resolve: { alias: { "@": "./src" } },
  generators: {
    orm: { out: "src/db/generated/orm.generated.ts", schema: "./src/db/schema.ts", provider: "./src/db/orm-provider.ts", client: "getOrmClient" },
    aot: { out: ".better-schemic/schema.aot.ts", importIn: ["src/index.ts"] },
  },
  generated: { tsNocheck: true, eslintDisable: true, knipAutoWrite: true },
});
```

```sh
sc generate          # runs both; --only orm|aot, --watch, --config available
```

With `generators.aot.installVia: "orm"` (the default) the generated ORM facade imports the AOT
bootstrap, so there is no manual bootstrap import in the entry point or test setup. Aliases declared
in `resolve.alias` must also appear in the app's tsconfig `paths` for zod-compiler's own loader;
`sc compile` says so if it hits one it cannot resolve.

Use both halves: `sc compile` for authored `s.*` fields, and `better-schemic/plugin` for plain Zod
schemas in the app (route contracts, DTOs). The plugin wraps `zod-compiler/bun` and is meant for
`Bun.build({ plugins: [betterSchemic()] })` — including `bun build --compile --aot`:

```ts
import { betterSchemic } from "better-schemic/plugin";
await Bun.build({
  entrypoints: ["src/server.ts"],
  plugins: [betterSchemic()],
  compile: true,
});
```

## ORM API highlights (typed callbacks, prepared reads, hybrid search)

```ts
import { defineSearch, orm, param } from "better-schemic/orm";
import { defineFn, s, table } from "better-schemic";

const client = orm(conn, { schema: { users: User } });

// Callbacks run at COMPILE time and emit the same SQL as the object form.
const adults = await client.users.findMany({
  where: (u) => u.age.gte(18),
  select: (u) => ({ id: u.id, name: u.name }),
  orderBy: (u) => u.age.desc(),
});

// Compile once, replay with fresh named values.
const byName = client.users
  .findMany({ where: { name: param<string>("name") } })
  .prepare("users.by-name");
await byName.execute({ name: "Ada" });

// Several operations, ONE atomic round-trip, typed tuple result.
const [rows, total] = await client.batch(
  client.users.findMany({ limit: 10 }),
  client.users.count({ where: { active: true } }),
);

// BM25 + ANN + a custom scorer, fused with SurrealDB's search::rrf.
const jw = defineFn("jw", { a: s.string(), b: s.string() }, s.string());
const searchUsers = defineSearch(User, {
  select: ["id", "name"],
  sources: {
    bm25: { kind: "bm25", field: "name" },
    ann: { kind: "ann", field: "embedding", k: 5 },
    fuzzy: { kind: "fuzzy", field: "name", fn: "jw" },
  },
  fuse: { method: "rrf", k: 60 },
});
const hits = await searchUsers(client, { query: "Ada", embedding: [0.1, 0.2, 0.3] });
```

## Docs

Full guides, concepts, and reference live at
[docs](https://github.com/NONSTANDARDCODE/better-schemic). Feature maps:
[docs/COVERAGE.md](docs/COVERAGE.md) (schema/DDL) and
[docs/ORM-COVERAGE.md](docs/ORM-COVERAGE.md) (runtime ORM surface), [docs/AI-API.md](docs/AI-API.md) (AI context, guarded queries and tools); the live-verified SurrealQL the
ORM emits is [docs/orm-syntax-map.md](docs/orm-syntax-map.md), and the milestone plan is
[ROADMAP.md](../../ROADMAP.md). This package is part of the
[Better-schemic](https://github.com/NONSTANDARDCODE/better-schemic) toolkit.

## License

[MIT](./LICENSE) © NONSTANDARDCODE
