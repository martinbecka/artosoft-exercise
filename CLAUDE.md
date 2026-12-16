# Rules

- **Git:** work only on `main`; never create branches; never force-push, rebase or reset; commit message is one short sentence
- **Never read:** `TASK.md` (with any tool, including grep or search)
- **Never modify:** `db/`, `services/`, `Dockerfile`, `docker-compose.yml`, `.dockerignore` (no edits, deletes, renames or new files)
- **Database:** contains real user data; tests must never clean it in any way (no `DELETE`, `TRUNCATE`, `DROP` or reset); tests may only touch rows they created themselves; never delete rows, not even their own
- **Tests:** write system and integration tests based on `SPEC.md`; never derive test steps or expected results from source code; keep every test independent so all can run in parallel; each test creates its own test data and never relies on existing data
- **Ask first:** any `git commit` or `git push`; updating `CLAUDE.md`; running `npm run down`; changing `package.json` or `package-lock.json`; running `npm install`, `npm ci`, `npm uninstall`, `npm update`, `npx playwright install`
