# ORM performance baseline

Generated 2026-11-29T16:58:48.144Z against ws://127.0.0.1:18000 (disposable SurrealDB surrealdb-3.2.2+20260720.fdcb328). Bun 1.4.6.

| Scenario | iterations | median ms | p95 ms | p99 ms | ops/s | round-trips/op |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| findUnique(id) | 30 | 0.637 | 1.442 | 1.726 | 1570 | 1 |
| findFirst(active) | 30 | 0.717 | 2.274 | 2.333 | 1394 | 1 |
| findMany(where+order+limit) | 30 | 4.479 | 52.362 | 56.902 | 223 | 1 |
| count(active) | 30 | 1.461 | 1.856 | 1.988 | 685 | 1 |
| create | 30 | 0.796 | 1.840 | 2.233 | 1256 | 1 |
| createMany(100) | 20 | 9.449 | 23.294 | 23.294 | 106 | 1 |
| update(age) | 30 | 0.592 | 1.234 | 1.605 | 1689 | 1 |
| delete(id) | 20 | 0.998 | 3.060 | 3.060 | 1002 | 2 |
| findMany@100k(limit 25) | 20 | 3.854 | 5.181 | 5.181 | 259 | 1 |
| count@100k | 10 | 153.291 | 175.934 | 175.934 | 7 | 1 |

Compile-only (client-side SQL generation, 1000 runs): median 0.0217 ms, p95 0.0491 ms.
