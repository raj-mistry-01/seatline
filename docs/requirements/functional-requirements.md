# Seatline Functional Requirements

## Accounts and access

| ID | Requirement |
| --- | --- |
| FR-01 | An attendee can register through the UI and `POST /api/auth/register`, and sign in through the UI and `POST /api/auth/login`. Successful sign-in issues an authentication token. |
| FR-02 | The API requires a valid token for event and booking endpoints. It restricts event management and seat additions to admins and restricts cancellation to the booking owner. |

## Events and discovery

| ID | Requirement |
| --- | --- |
| FR-03 | Each event has a unique ID, a unique event code, a name, a venue, a category, a start date and time, a ticket price, and an available seat count. |
| FR-04 | Signed-in users can browse all upcoming events through the dashboard and `GET /api/events`. |
| FR-05 | Signed-in users can search and filter events by name, venue, category, date range, and price range through the UI and `GET /api/events/search`. |
| FR-06 | Admins can create, update, and delete events through the admin UI and `POST /api/events`, `PUT /api/events/:id`, and `DELETE /api/events/:id`. Creating or updating an event with a code already used by another event returns a clear error. Deleting an event closes it to new bookings and removes it from upcoming listings and search. |
| FR-07 | Admins can increase an event’s available seat count through the admin UI and `POST /api/events/:id/add-seats` by submitting the number of seats to add. |

## Booking and cancellation

| ID | Requirement |
| --- | --- |
| FR-08 | A signed-in attendee can select a ticket quantity and book through `POST /api/events/:id/book`. Availability is tracked by quantity per event. The UI disables booking for sold-out events and events that have started. |
| FR-09 | Booking requires a whole-number quantity of at least one, enough available tickets, and an event that has yet to start. The API rejects invalid requests with a clear error and preserves availability. If two requests compete for the last ticket, at most one succeeds. |
| FR-10 | A successful booking reduces availability by the ticket quantity and saves a confirmed booking with the user, event, quantity, booking timestamp, status, and total price based on the event price at booking time. The total remains available in the booking record after an event price change. |
| FR-11 | If a booking request times out, the attendee can retry the same attempt. If it already succeeded, the API returns the original booking without taking more tickets. |
| FR-12 | Signed-in users can view their own confirmed and cancelled bookings through My Bookings and `GET /api/bookings/me`. |
| FR-13 | The booking owner can cancel a confirmed booking before the event starts through `POST /api/bookings/:id/cancel`. Cancellation changes the status to cancelled and restores the booked ticket quantity once, including when cancellation requests overlap. My Bookings shows the Cancel button only for eligible bookings. |
| FR-14 | When an admin deletes an event, Ticketing cancels its confirmed bookings and preserves them in My Bookings. Affected attendees see an in-app notice explaining that the organizer cancelled the event and their booking. Previously cancelled bookings retain their original cancellation details. |

Ticket prices are used to calculate booking totals. Payment processing and assigned seat selection are outside the assessment’s functional scope.
