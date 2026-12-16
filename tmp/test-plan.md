# Test plan

Flow tests based on the rules in `SPEC.md`, prioritized by severity for a shared, multi-tenant system:
the worst failures are planning the wrong amount for a customer (duplicates, lost cancels) or mixing
data between customers. Input validation and non-functional tests are skipped for now.

| # | Test | Flow | Rules | Severity |
|---|---|---|---|---|
| **T1** | **Confirmed orders are planned correctly and kept per customer** | Two customers each create a multi-line order and confirm in parallel. Poll until each order has exactly one `planned` production order per line, with the same product and quantity, within 15 s. Nothing from one order appears under the other. | R1, R4, isolation | Critical |
| **T2** | **Cancel cascades, and late or replayed messages can't revive it** | Confirm, then wait until everything is planned. Cancel and poll until all production orders are `cancelled` within 15 s. Replay the original confirm message (its real `message_id`), then send a fresh late message for the same order. After both are processed, everything is still `cancelled` with the same row count. | R3, R4, R5, R6 | Critical |
| **T3** | **Duplicates never cause overproduction** | 10 parallel confirms of one draft give exactly one `200`. Wait for planning, then deliver that order's real message 5 times in parallel. All 5 are recorded in `received_message`, and the production orders stay identical: same ids, no extra rows. | R5, R1, concurrency | Critical |
| **T4** | **Drafts never reach production** | Create a draft and send a message for it directly. After it's processed, `GET /production-orders` returns `[]`. Then confirm it, and it gets planned within 15 s. Confirming again gives `409`. | R2, R1, R4 | High |
| **T5** | **Rapid confirm then cancel ends with nothing planned** | Confirm, then cancel straight away. After all of the order's messages are processed, no production order is `planned`: the list is either empty or all `cancelled`. | R3, R6 | High |
| **T6** | **Internal events reject a missing or wrong secret** | Confirm an order and wait until it is planned. Send a message for it to `/internal/events` without the `x-internal-secret` header, then with a wrong secret. Neither call returns `202`, no `received_message` row is recorded for those `requestId`s, and the production orders stay unchanged. | — | High |

## Rule coverage

| Rule | Tests |
|---|---|
| R1: one production order per order line | T1, T3, T4 |
| R2: a draft is never sent to production | T4 |
| R3: cancel cancels all production orders | T2, T5 |
| R4: R1 and R3 within 15 s | T1, T2, T4 |
| R5: a repeated `requestId` changes nothing | T2, T3 |
| R6: messages may arrive out of order | T2, T5 |

## Skipped for now

- Input validation of the orders API (`400`, `404`, `409`, `422`): low severity.
- Isolated functional tests (e.g. boundary value analysis, equivalence partitioning): the plan focuses on whole flows.
- Non-functional tests (load, timing under load, retries and expiry): later.
