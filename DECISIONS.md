**Test data:**

- Real user data are intact, tests reuse shared base test data (customer, product and product_category), while customer orders are created dynamically per test. All seed rows are marked with the QA-TEST identifier. Each test creates its own orders and only reads rows filtered by its own orderId or requestId.

**Waiting:**

(According to Claude AI)

- No fixed sleeps. Tests poll with expect.poll every 250 ms with a 15 s timeout, which is rule 4's own limit.
- Expected results are polled from GET /production-orders until they match.
- "Nothing happened" checks only run after waitUntilProcessed: all of the order's queue events are sent, production received them, and every message has processed_at.
- If it never finishes, the test fails after 15 s and says what's missing, for example "2 message(s) not processed yet" or "1 queue event(s) expired". The poll also shows the last result next to the expected one.

**`CLAUDE.md`:**

- Mainly not reading from source code, because agents sometimes try to write passing tests according to backend implementation, possibly allowing to miss real bugs.
- And many other rules revolve around permissions (handy when working with real prod data).

**Trust:**

- Test procedures and scripts are manualy reviewed, including checking some workflows end-to-end.
- Real application bugs found during testing.

(Overruling according to Claude AI)

- I switched from new customers and products in every test to shared, fixed seed rows.
- I stopped the agent writing helpers before the database was analysed.
- I cut the 48 proposed cases down to 6 flow tests.
- I removed implementation details from the test plan.

**Findings:**

Two bugs found:

1. Cancel leaves production orders planned (breaks rule 3). 
2. A repeated message creates extra production orders (breaks rule 5) (Meaning mass overproduction).

Both bugs lead to money loss and waste of goods.

I would place both under high severity bugs, fix before release.

**Next:**

- CLAUDE.md is shared between whole team, so I would think about separtion requrired rules into agent folder and leave only team related stuff.
- QA/Testing rules should not block other dev team agents.
- It would be handy to standardize way, how to derive tests from specs repeatably, so that coverage and traceability can be achieved.
- Non-functional testing should be prioritized.
- Add different rules/agents per test level.
- Cleaning exclusively dynamic test data from DB. 
- LLM-as-a-judge should be used more often during work.