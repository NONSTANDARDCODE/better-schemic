# ORM performance baseline

Generated 2026-11-29T15:53:34.739Z against ws://127.0.0.1:18000 (disposable SurrealDB v3.2.2). Bun 1.4.6.

| Scenario | iterations | median ms | p95 ms | p99 ms | ops/s | round-trips/op |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| findUnique(id) | 30 | 0.606 | 0.899 | 0.939 | 1650 | 1 |
| findFirst(active) | 30 | 0.732 | 1.026 | 1.140 | 1367 | 1 |
| findMany(where+order+limit) | 30 | 3.788 | 5.935 | 13.839 | 264 | 1 |
| count(active) | 30 | 2.372 | 5.774 | 8.146 | 422 | 1 |
| create | 30 | 0.756 | 2.966 | 4.275 | 1322 | 1 |
| createMany(100) | 20 | 11.639 | 45.102 | 45.102 | 86 | 1 |
| update(age) | 30 | 18.566 | 27.227 | 27.267 | 54 | 1 |
| delete(id) | 20 | 1.254 | 4.939 | 4.939 | 797 | 1 |
| findMany@100k(limit 25) | 20 | 3.681 | 7.282 | 7.282 | 272 | 1 |
| count@100k | 10 | 150.251 | 237.124 | 237.124 | 7 | 1 |

Compile-only (client-side SQL generation, 1000 runs): median 0.0247 ms, p95 0.0553 ms.
