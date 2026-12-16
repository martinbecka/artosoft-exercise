import { test as base } from '@playwright/test';
import pg from 'pg';
import { ORDERS_DB_URL, PRODUCTION_DB_URL } from './env.ts';

// Read-only database access for the tests: one small pool per worker and database.
// Tests only SELECT through these; seed data is inserted once by global-setup.ts.

type WorkerFixtures = {
  ordersDb: pg.Pool;
  productionDb: pg.Pool;
};

function poolFixture(
  connectionString: string,
): [({}, use: (pool: pg.Pool) => Promise<void>) => Promise<void>, { scope: 'worker' }] {
  return [
    async ({}, use) => {
      const pool = new pg.Pool({ connectionString, max: 2 });
      await use(pool);
      await pool.end();
    },
    { scope: 'worker' },
  ];
}

export const test = base.extend<{}, WorkerFixtures>({
  ordersDb: poolFixture(ORDERS_DB_URL),
  productionDb: poolFixture(PRODUCTION_DB_URL),
});

export { expect } from '@playwright/test';
