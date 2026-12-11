# Seatline TDD Workflow

## Set up the test tooling on `tdd-setup`

1. Create the TypeScript workspace. Keep a separate `package.json` for each service and the React frontend so each package can declare its dependencies and run its own tests.
2. Configure Vitest with shared defaults and package-level test scripts. Provide a root `npm test` command that runs the suite once and exits with a failure status if any test fails. Individual packages can run their own tests during development.
3. Set up isolated PostgreSQL test databases. Apply the owning service's migrations before its integration suite, and isolate test data so each test starts from a known state. Use dedicated test credentials and connection settings.
4. Verify the setup with one unit smoke test and one test that connects to real PostgreSQL. The setup is ready when a fresh checkout can run both through the root command using documented test prerequisites.

## Run the Identity tests locally

Use Node.js 22.12 or newer and install the workspace dependencies with `npm ci`. Run `npm run test:unit` for the unit suite.

For the full suite, create a PostgreSQL database named `identity_test` using your local PostgreSQL instance. Give a dedicated test role access to that database and set `IDENTITY_TEST_DATABASE_URL` in your shell to its connection string. For example, in PowerShell:

```powershell
$env:IDENTITY_TEST_DATABASE_URL = 'postgresql://identity_test:YOUR_TEST_PASSWORD@127.0.0.1:5432/identity_test'
npm test
```

For local development, you can also set `IDENTITY_TEST_DATABASE_URL` in `services/identity/.env.test.local`. Git ignores this file. CI can provide the same setting as an environment variable.

Each `npm test` or `npm run test:report` run updates `services/identity/.vitest/junit.xml` and keeps a timestamped copy under `services/identity/.vitest/history/`. This preserves earlier runs, including failed test runs. The generated reports are ignored by Git.

Apply the Identity SQL scripts to `identity_test` before running the registration suite. Each test uses unique email addresses, and the suite removes its own records during cleanup.

## Configure the Identity service database

Apply `01_schema.sql` followed by `02_indexes.sql` from `db/db_scripts/identity/` on `feature/db-scripts` to the local `identity_db` database. Run these scripts in pgAdmin as a separate setup step. Identity checks for the `users` table on startup.

Set the application connection in `services/identity/.env.local`. Use a PostgreSQL role with access to `identity_db` and URL-encode special characters in the password. Git ignores this file.

```dotenv
IDENTITY_DATABASE_URL=postgresql://USER:PASSWORD@127.0.0.1:5432/identity_db
```

Build and start the service from the repo root with `npm run build -w @seatline/identity` and `npm start -w @seatline/identity`. Keep `IDENTITY_TEST_DATABASE_URL` in `.env.test.local` connected to `identity_test`.

## Repeat Red → Green → Refactor for each behavior

| Step | What to do | What Git should show |
| --- | --- | --- |
| Red | Write a test for one observable behavior and run it. Check that it fails because that behavior is missing or incorrect. | Commit the failing test with a message naming the expected behavior. |
| Green | Implement the smallest change that satisfies the test. Run the test and the existing suite for that package. | Commit the implementation that makes the test pass. |
| Refactor | Improve the code or tests if needed, then rerun the suite. | Commit a refactor when there is a concrete improvement to make. |

For example, start Identity with a test that a new email can register. Then add a separate cycle for duplicate email and another for sign-in. The registration tests stay in the suite as the service grows.

Add a `Co-authored-by` trailer to every AI-assisted commit, with two blank lines immediately before the trailer. Keep the assessment's complete AI chat history for submission.

## Choose tests by behavior

| Test | Use it when | Seatline example |
| --- | --- | --- |
| Unit | A business rule can be exercised in isolation. | Reject a fractional ticket quantity. |
| Functional API | The behavior is visible through an HTTP request and response. | Registration accepts a valid email, or Ticketing rejects a cancellation from someone who does not own the booking. |
| Database integration | Correctness depends on real constraints, transactions, or concurrent writes. | Submit two simultaneous requests for the last ticket. Assert that one succeeds and PostgreSQL contains one booking with zero tickets left. |
| Cross-service integration | Correctness depends on messages moving between services. | Publish a committed Ticketing update through Debezium and Kafka, then verify that Projection updates the listing Discovery serves. |

Use the smallest test that proves the behavior. An HTTP test backed by real PostgreSQL can cover the API contract and database behavior together. Add Kafka and Debezium to the test environment when the projection flow is ready to exercise.

## Run the same suite in CI

CI installs dependencies from the lockfile, starts the test dependencies, and runs the root test command. Run it on pushes and pull requests. Each completed feature should pass the full suite before merge. A Red commit can appear in feature history as part of TDD.

Generate a JUnit test report with Vitest and publish it as a CI artifact for review and assessment submission. Run coverage alongside the suite when reporting coverage results.
