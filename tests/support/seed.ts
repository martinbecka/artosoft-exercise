// Reference data the tests need but that has no API (see tmp/seed-data.md).
// It is inserted once per test run by global-setup.ts and reused by all tests; tests never change it.
// Every code, SKU and name starts with QA-TEST, and ids use their own range starting with `f`.

export const SEED_CUSTOMERS = {
  kavarna: { id: 'f1000000-0000-4000-8000-000000000001', code: 'QA-TEST-KAVARNA', name: 'QA-TEST Kavárna Testovací' },
  obchod: { id: 'f1000000-0000-4000-8000-000000000002', code: 'QA-TEST-OBCHOD', name: 'QA-TEST Obchod Testovací' },
} as const;

export const SEED_CATEGORY = {
  id: 'f2000000-0000-4000-8000-000000000001',
  name: 'QA-TEST Pečivo',
} as const;

export const SEED_PRODUCTS = {
  bread: { id: 'f3000000-0000-4000-8000-000000000001', sku: 'QA-TEST-CHL-500', name: 'QA-TEST Chléb pšeničný 500 g' },
  roll: { id: 'f3000000-0000-4000-8000-000000000002', sku: 'QA-TEST-ROH-43', name: 'QA-TEST Rohlík 43 g' },
  cake: { id: 'f3000000-0000-4000-8000-000000000003', sku: 'QA-TEST-KOL-80', name: 'QA-TEST Koláč tvarohový 80 g' },
} as const;
