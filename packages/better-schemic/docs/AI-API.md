# AI API — `better-schemic/orm`

Uma superfície pequena e provider-agnóstica para levar schema, regras e tools ao modelo **sem
escrever prompt nem validação duplicada na aplicação**. Nada aqui é específico de um app: o ORM é a
fronteira; a aplicação só declara.

```ts
import { orm, ai, defineProcedure } from "better-schemic/orm"
import { s, table, defineMetric, defineGlossary } from "better-schemic"
import { z } from "better-schemic/zod"

const Order = table("order", {
  status: s.string().describe("Estado do pedido. Apenas `paid` entra no faturamento."),
  total: s.number().describe("Total já com desconto; some para faturamento."),
}).describe("Uma venda registrada.")

// `.describe()` é a ÚNICA autoria: Zod/JSON Schema, `COMMENT` do DDL, `describeSchema()` e prompt.
const catalog = ai.context({ orders: Order }, {
  expose: ["orders"],
  glossary: defineGlossary({
    faturamento: { definition: "Soma de order.total.", metric: "revenue", synonyms: ["receita"] },
  }),
  metrics: [defineMetric({ from: Order, key: "revenue", measure: { field: "total", op: "sum" } })],
  values: { "order.status": "fromEnum" },
})

const db = orm(conn, { schema: { orders: Order }, ai: { provider } })

const answer = await db.ai.query("Quanto faturei no mês passado?", {
  context: catalog,
  policy: ai.policy({ readOnly: true, limit: 50, timeout: "2s", retries: { attempts: 2 } }),
  telemetry: (event) => metrics.observe(event),
})
// { rows, meta: { version, attempt, explain }, query? } — SQL bruto é opt-in (`includeQuery`).
```

## Superfície

| API | Papel |
| --- | --- |
| `.describe(text)` | Uma autoria para Zod, `COMMENT` do DDL, descritor e prompt. `$comment()` explícito vence. |
| `ai.context(schema, opts)` | Catálogo com `system`, `dynamic(input)`, `messages(question, input)` e `version` (hash do schema). |
| `ai.policy(opts)` | Política congelada: `readOnly`, `readRole`, `limit`, `timeout`, `retries`, `capabilities`. |
| `orm.ai.query(question, opts)` | gera → valida → `EXPLAIN` → normaliza `LIMIT`/`TIMEOUT` → executa → devolve linhas; re-prompt sanitizado. |
| `ai.tool(procedure, opts)` | Deriva JSON Schema, validação, erro estruturado, idempotência, undo e projeções OpenAI/MCP do schemic. |
| `ai.registry(tools)` | Ordem estável, nomes únicos, `execute(name, args)`. |
| `ai.contextTools(catalog)` | `schema_context`, `value_hints`, `example_context` — read-only. |

## Contratos

- **Prefixo cacheado:** `catalog.system` não depende da pergunta; `messages()` sempre termina com a
  pergunta do usuário. Valores de baixa cardinalidade e exemplos ficam na mensagem do meio.
- **Fronteira de segurança:** a query gerada precisa ser um `SELECT` único, sem `fn::`, `http::`,
  `sleep`, escrita ou identificador fora do allowlist. `LIMIT`/`TIMEOUT` escolhidos pelo modelo são
  removidos e os da policy são cravados no próprio SurrealQL.
- **Retries:** `parse`/`unknown-field`/`timeout`/`conflict`/provider transitório são classificados;
  o diagnóstico devolvido ao modelo é `{ code, message, hint, retryable }` (sem SQL, stack ou
  literais). `permission` e resultado vazio nunca são reenviados.
- **Tools:** o runner nunca lança; chaves desconhecidas são descartadas pelo Zod antes do `run`;
  `idempotencyKey` é derivado do nome + args; `undo` vem da própria spec de escrita.
- **Provider:** injetável (`ai: { provider }` no `orm(...)`, ou `options.provider` na chamada). A
  biblioteca não depende de nenhum SDK de IA.

Ver também: `test/surreal/unit/orm-ai.test.ts` e `test/surreal/types/orm-ai.assert.ts`.
