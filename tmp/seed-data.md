# Test seed data (orders_db)

Reference data the tests need but that has no API (customers, categories, products). It is inserted
once per test run and reused; tests never change it. Orders are always created through the API.

The rows mirror the demo data but are clearly marked as test data:

- every code, SKU and name starts with `QA-TEST`, so `WHERE code LIKE 'QA-TEST%'` finds all test data;
- ids use their own range starting with `f`, which doesn't collide with the demo prefixes
  `c0`, `ca`, `d0`, `a0` and `e0`.

## customer (2 rows)

| id | code | name |
|---|---|---|
| `f1000000-0000-4000-8000-000000000001` | `QA-TEST-KAVARNA` | QA-TEST Kavárna Testovací |
| `f1000000-0000-4000-8000-000000000002` | `QA-TEST-OBCHOD` | QA-TEST Obchod Testovací |

Two customers are needed for the isolation check in T1.

## product_category (1 row)

| id | name |
|---|---|
| `f2000000-0000-4000-8000-000000000001` | QA-TEST Pečivo |

## product (3 rows, all active)

| id | sku | name | category_id | is_active |
|---|---|---|---|---|
| `f3000000-0000-4000-8000-000000000001` | `QA-TEST-CHL-500` | QA-TEST Chléb pšeničný 500 g | `f2000000-…-000000000001` | `true` |
| `f3000000-0000-4000-8000-000000000002` | `QA-TEST-ROH-43` | QA-TEST Rohlík 43 g | `f2000000-…-000000000001` | `true` |
| `f3000000-0000-4000-8000-000000000003` | `QA-TEST-KOL-80` | QA-TEST Koláč tvarohový 80 g | `f2000000-…-000000000001` | `true` |

## Insert

Idempotent, so it runs safely on every test run: `ON CONFLICT DO NOTHING` without a target skips the
row on any unique clash (id, code, SKU or category name), so later runs insert nothing.

```sql
INSERT INTO customer (id, code, name) VALUES
  ('f1000000-0000-4000-8000-000000000001', 'QA-TEST-KAVARNA', 'QA-TEST Kavárna Testovací'),
  ('f1000000-0000-4000-8000-000000000002', 'QA-TEST-OBCHOD', 'QA-TEST Obchod Testovací')
ON CONFLICT DO NOTHING;

INSERT INTO product_category (id, name) VALUES
  ('f2000000-0000-4000-8000-000000000001', 'QA-TEST Pečivo')
ON CONFLICT DO NOTHING;

INSERT INTO product (id, sku, name, category_id, is_active) VALUES
  ('f3000000-0000-4000-8000-000000000001', 'QA-TEST-CHL-500', 'QA-TEST Chléb pšeničný 500 g', 'f2000000-0000-4000-8000-000000000001', true),
  ('f3000000-0000-4000-8000-000000000002', 'QA-TEST-ROH-43', 'QA-TEST Rohlík 43 g', 'f2000000-0000-4000-8000-000000000001', true),
  ('f3000000-0000-4000-8000-000000000003', 'QA-TEST-KOL-80', 'QA-TEST Koláč tvarohový 80 g', 'f2000000-0000-4000-8000-000000000001', true)
ON CONFLICT DO NOTHING;
```

## Created dynamically, never seeded

- `customer_order`, `customer_order_item`: only through `POST /orders`, one order per test.
- `change_event`, `received_message`, `production_order`: created by the system; tests only read
  them, filtered by their own `orderId` or `requestId`.

## Risks

- **Changed rows go unnoticed by the insert:** other people use the database, and someone could change
  our rows (e.g. deactivate a product). Setup should check the rows and fail with a clear message.
- **A test that needs to change a product** (e.g. deactivate it after an order is created) would need
  its own product created on the fly. None of the planned tests does that.
