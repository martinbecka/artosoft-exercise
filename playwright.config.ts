import { defineConfig } from '@playwright/test';
import { ORDERS_URL } from './tests/support/env.ts';

export default defineConfig({
  testDir: './tests',
  globalSetup: './tests/support/global-setup.ts',
  fullyParallel: true,
  workers: 4,
  retries: 0,
  timeout: 60_000,
  reporter: [['list']],
  use: { baseURL: ORDERS_URL },
});
