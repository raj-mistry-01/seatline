# Seatline Development Plan

## Day 1 · Design and start the backend

1. **Design the system.** Use Identity for accounts, Ticketing for events and bookings, Discovery for REST and GraphQL queries, and Projection for applying Kafka updates to the read model. Run three PostgreSQL instances, each with one database. See the [component diagram](docs/hld/component.md), [database choices](docs/db/database-choices.md), and [communication patterns](docs/hld/communication-patterns.md).
2. **Build the backend with TDD.** Write failing tests first, implement the behavior, then refactor. Work in small commits and record AI assistance as required by the assessment.

## Day 2 · Complete the application

3. **Build the React frontend.** Connect it to the API and verify the full user and admin flows, from finding an event to booking or cancelling tickets and managing events.

## Day 2–3 · Deliver and submit

4. **Set up CI and deploy.** Run the tests automatically, deploy the app, and verify the live booking and cancellation flows. Automate deployment if time permits.
5. **Prepare the submission.** Verify local setup from a fresh checkout. Finish the README, screenshots, test report, AI disclosure, and chat history. Verify the public repository link or Git bundle before submitting.
