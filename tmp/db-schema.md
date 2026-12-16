# Database schema

Built from `db/01-orders.sql` and `db/02-production.sql`.

- Solid lines are real foreign keys (within `orders_db`).
- Dotted lines are logical links with no foreign key, mostly across the two databases.

```mermaid
erDiagram
    %% ---------- orders_db ----------
    customer {
        uuid id PK
        text code UK
        text name
    }
    product_category {
        uuid id PK
        text name UK
    }
    product {
        uuid id PK
        text sku UK
        text name
        uuid category_id FK
        boolean is_active "default true"
    }
    customer_order {
        uuid id PK
        text number UK "OB-001001, OB-001002, ..."
        uuid customer_id FK
        order_status status "draft | confirmed | cancelled"
        date delivery_date
        timestamptz created_at
    }
    customer_order_item {
        uuid id PK
        uuid order_id FK "on delete cascade"
        integer position "unique per order"
        uuid product_id FK
        integer quantity "> 0"
    }
    change_event {
        uuid id PK
        uuid entity_id "order id, no FK"
        change_event_status status "pending | sending | sent | expired"
        uuid message_id "= requestId of the message"
        integer attempts
        timestamptz next_attempt_at
        text error
        timestamptz sent_at
        timestamptz created_at
    }

    %% ---------- production_db ----------
    received_message {
        uuid id PK
        uuid request_id "indexed, not unique"
        uuid_array order_ids "uuid[]"
        timestamptz received_at
        timestamptz processed_at "set when finished"
        text result "processed | skipped | failed"
    }
    production_order {
        uuid id PK
        uuid order_id "indexed, no FK"
        uuid order_item_id "no FK"
        uuid product_id "no FK"
        integer quantity
        production_order_status status "planned | cancelled"
        timestamptz created_at
    }

    %% real foreign keys
    product_category ||--o{ product : "category_id"
    customer ||--o{ customer_order : "customer_id"
    customer_order ||--o{ customer_order_item : "order_id"
    product ||--o{ customer_order_item : "product_id"

    %% logical links, no foreign key
    customer_order ||..o{ change_event : "entity_id"
    change_event }o..o{ received_message : "message_id = request_id"
    customer_order ||..o{ production_order : "order_id"
    customer_order_item ||..o{ production_order : "order_item_id"
    product ||..o{ production_order : "product_id"
```
