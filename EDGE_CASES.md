# Seatline Edge Cases

1. **Competing for the last ticket.** Two users try to book the last available ticket at the same time.
2. **Availability changes while booking.** A user sees tickets available, but fewer tickets remain by the time they confirm.
3. **Invalid ticket quantity.** A user submits zero, a negative number, a fraction, or no quantity.
4. **Repeated cancellation.** Two cancellation requests arrive for the same booking, or the user tries again after it has already been cancelled.
5. **Seat changes overlap.** An admin adds seats while another user books or cancels tickets for the same event.
6. **Booking or cancellation stops halfway.** Availability changes, but saving or updating the booking fails.
7. **Booking confirmation is lost.** A booking succeeds, but the user sees a timeout and retries because they don’t know whether they have tickets.
8. **Event deletion with existing bookings.** An admin tries to delete an event that users have already booked.
9. **Ticket price changes.** An admin changes the price while someone is confirming a booking or after someone has already booked.
10. **Event starts during booking or cancellation.** A user opens the page before the event starts, but their request arrives at or after the start time.
11. **Unauthorized action.** A user tries to cancel someone else’s booking or perform an admin-only action.
12. **Duplicate event code.** An admin tries to create or update an event using a code that another event already uses.
13. **Invalid seat addition.** An admin submits zero, a negative number, a fraction, or no quantity when adding seats.
