# Workflow from SPEC.md

## Confirm or cancel an order

```mermaid
sequenceDiagram
    autonumber
    actor Client as Client / test
    participant O as orders service
    participant ODB as orders_db
    participant D as dispatcher
    participant P as production service
    participant PDB as production_db

    Client->>O: POST /orders/:id/confirm (or /cancel)
    O->>ODB: save order change + change_event row (one transaction)
    O-->>Client: 200 and the order (409 if wrong state)

    loop until sent, or about 30 s of retries
        D->>ODB: read pending change_event
        D->>P: POST /internal/events { requestId = message_id, items: [{ id }] }
        P->>PDB: insert received_message (repeats included)
        P-->>D: 202 "received"
        D->>ODB: change_event.status = sent
    end
    Note over D,ODB: no success within about 30 s: status = expired

    Note over P: planning happens after the answer
    P->>O: GET /orders/:id (reads the current order)
    O-->>P: order with its lines
    alt order confirmed
        P->>PDB: one production_order per line (planned)
    else order cancelled
        P->>PDB: production orders of the order become cancelled
    else repeated requestId
        P->>PDB: nothing changes
    end
    P->>PDB: received_message.processed_at = now

    Client->>P: GET /production-orders?orderId= (poll, done within 15 s)
    P-->>Client: [{ id, orderId, orderItemId, productId, quantity, status }]
```

## Order status

```mermaid
stateDiagram-v2
    [*] --> draft: POST /orders (201)
    draft --> confirmed: confirm (200)
    confirmed --> cancelled: cancel (200)
    draft --> cancelled: cancel (200)?
    confirmed --> confirmed: confirm again (409)
    cancelled --> cancelled: cancel again (409)
    note right of draft: never sent to production
    note right of cancelled: all production orders cancelled
```

The `draft --> cancelled` transition is marked `?`: the spec only says cancel returns `409` when the
order is already cancelled, so cancelling a draft seems allowed, but the spec doesn't say what happens.

**Note:** cancelling a draft is probably expected behavior. Rule 2 says a draft is never sent to
production, and rule 3 says cancelling a confirmed order cancels its production orders, so a cancelled
draft should simply have no production orders. To be verified later by a test (check the response).
