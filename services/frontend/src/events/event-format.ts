export const eventDate = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
export const eventTime = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' });
export const quantity = new Intl.NumberFormat('en-IN');

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0 });

export function eventPrice(paise: number) {
  return paise === 0 ? 'Free' : currency.format(paise / 100);
}

export function availability(tickets: number) {
  return tickets === 0 ? 'Sold out' : `${quantity.format(tickets)} ${tickets === 1 ? 'ticket' : 'tickets'} available`;
}
