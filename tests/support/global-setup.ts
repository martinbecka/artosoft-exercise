import pg from 'pg';
import { ORDERS_DB_URL } from './env.ts';
import { SEED_CATEGORY, SEED_CUSTOMERS, SEED_PRODUCTS } from './seed.ts';

// Runs once before all tests. Inserts the seed rows if they are missing, then checks that they are
// still as expected. The database is shared and holds real data: this only INSERTs with
// ON CONFLICT DO NOTHING, and never updates or deletes anything. A changed row stops the run.

const customers = Object.values(SEED_CUSTOMERS);
const products = Object.values(SEED_PRODUCTS);

async function insertSeed(db: pg.Client): Promise<void> {
  await db.query('BEGIN');
  try {
    for (const c of customers) {
      await db.query(
        'INSERT INTO customer (id, code, name) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
        [c.id, c.code, c.name],
      );
    }
    await db.query(
      'INSERT INTO product_category (id, name) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [SEED_CATEGORY.id, SEED_CATEGORY.name],
    );
    for (const p of products) {
      await db.query(
        'INSERT INTO product (id, sku, name, category_id, is_active) VALUES ($1, $2, $3, $4, true) ON CONFLICT DO NOTHING',
        [p.id, p.sku, p.name, SEED_CATEGORY.id],
      );
    }
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  }
}

async function findProblems(db: pg.Client): Promise<string[]> {
  const problems: string[] = [];

  const customerRows = await db.query<{ id: string; code: string; name: string }>(
    'SELECT id, code, name FROM customer WHERE id = ANY($1)',
    [customers.map((c) => c.id)],
  );
  for (const c of customers) {
    const row = customerRows.rows.find((r) => r.id === c.id);
    if (!row) problems.push(`customer ${c.code} (${c.id}) is missing`);
    else if (row.code !== c.code || row.name !== c.name) problems.push(`customer ${c.code} (${c.id}) was changed`);
  }

  const categoryRows = await db.query<{ name: string }>(
    'SELECT name FROM product_category WHERE id = $1',
    [SEED_CATEGORY.id],
  );
  if (categoryRows.rows.length === 0) problems.push(`category ${SEED_CATEGORY.name} (${SEED_CATEGORY.id}) is missing`);
  else if (categoryRows.rows[0].name !== SEED_CATEGORY.name) problems.push(`category ${SEED_CATEGORY.name} was changed`);

  const productRows = await db.query<{ id: string; sku: string; name: string; category_id: string; is_active: boolean }>(
    'SELECT id, sku, name, category_id, is_active FROM product WHERE id = ANY($1)',
    [products.map((p) => p.id)],
  );
  for (const p of products) {
    const row = productRows.rows.find((r) => r.id === p.id);
    if (!row) problems.push(`product ${p.sku} (${p.id}) is missing`);
    else if (!row.is_active) problems.push(`product ${p.sku} is inactive`);
    else if (row.sku !== p.sku || row.name !== p.name || row.category_id !== SEED_CATEGORY.id) {
      problems.push(`product ${p.sku} was changed`);
    }
  }

  return problems;
}

export default async function globalSetup(): Promise<void> {
  const db = new pg.Client({ connectionString: ORDERS_DB_URL });
  await db.connect();
  try {
    await insertSeed(db);
    const problems = await findProblems(db);
    if (problems.length > 0) {
      throw new Error(
        `Seed data in orders_db is not as expected, tests not started:\n- ${problems.join('\n- ')}\n` +
          'Someone may have changed or taken these rows. Fix them by hand; the setup never updates rows.',
      );
    }
  } finally {
    await db.end();
  }
}
