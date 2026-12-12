import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { addTickets, cancelEvent, maxTickets, saveEvent, UnconfirmedChange, type ManagedEvent } from './events-api';

export type EventAction =
  | { type: 'create' }
  | { type: 'edit' | 'add' | 'cancel'; event: ManagedEvent };

const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const titles = {
  create: 'Create event', edit: 'Edit event', add: 'Add tickets', cancel: 'Cancel event',
};
const submitLabels = {
  create: 'Create event', edit: 'Save changes', add: 'Add tickets', cancel: 'Cancel event and bookings',
};

function localDateTime(value: string) {
  const date = new Date(value);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

function priceInput(paise: number) {
  const amount = BigInt(paise);
  return `${amount / 100n}.${String(amount % 100n).padStart(2, '0')}`;
}

function priceInPaise(value: string) {
  if (!/^\d{1,14}(?:\.\d{1,2})?$/.test(value)) {
    throw new Error('Enter a ticket price in rupees with up to two decimal places.');
  }
  const [rupees, paise = ''] = value.split('.');
  const amount = BigInt(rupees) * 100n + BigInt(paise.padEnd(2, '0'));
  if (amount > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Enter a smaller ticket price.');
  return Number(amount);
}

function field(data: FormData, name: string) {
  return String(data.get(name) ?? '').trim();
}

function Field({ label, name, children }: { label: string; name: string; children: ReactNode }) {
  return <div className="field"><label htmlFor={name}>{label}</label>{children}</div>;
}

export function EventDialog({ action, token, onClose, onSaved }: {
  action: EventAction;
  token: string;
  onClose: () => void;
  onSaved: (notice: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [error, setError] = useState('');
  const type = action.type;
  const event = 'event' in action ? action.event : undefined;
  const cancellation = type === 'cancel';
  const originalStart = event ? localDateTime(event.startsAt) : undefined;
  const ticketRoom = event ? maxTickets - event.availableSeats : maxTickets;

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { element?.close(); };
  }, []);

  async function submit(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    if (busy || unconfirmed) return;
    const data = new FormData(formEvent.currentTarget);
    setError('');
    setBusy(true);
    try {
      if (type === 'create' || type === 'edit') {
        const starts = field(data, 'startsAt');
        const date = new Date(starts);
        const code = field(data, 'code');
        const name = field(data, 'name');
        const venue = field(data, 'venue');
        const category = field(data, 'category');
        if (![code, name, venue, category].every(Boolean)) {
          throw new Error('Enter an event name, code, venue, and category.');
        }
        if (!Number.isFinite(date.getTime()) || (starts !== originalStart && localDateTime(date.toISOString()) !== starts)) {
          throw new Error('Enter a valid start time in your local time zone.');
        }
        const saved = await saveEvent(token, {
          code, name, venue, category,
          startsAt: event && starts === originalStart ? event.startsAt : date.toISOString(),
          ticketPricePaise: priceInPaise(field(data, 'price')),
          ...(type === 'create' && { availableSeats: Number(data.get('tickets')) }),
        }, event?.id);
        onSaved(type === 'create' ? `${saved.name} was created.` : `Changes to ${saved.name} were saved.`);
      } else if (event && type === 'add') {
        const seats = Number(data.get('tickets'));
        const saved = await addTickets(token, event.id, seats);
        onSaved(`${saved.name} now has ${saved.availableSeats.toLocaleString()} tickets available.`);
      } else if (event) {
        await cancelEvent(token, event.id);
        onSaved(`${event.name} and its confirmed bookings were cancelled.`);
      }
    } catch (cause) {
      setUnconfirmed(cause instanceof UnconfirmedChange);
      setError(cause instanceof Error ? cause.message : 'The change could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog className="event-dialog" ref={dialog} aria-labelledby="event-dialog-title" onCancel={(e) => {
      e.preventDefault();
      if (!busy) onClose();
    }}>
      <div className="dialog-heading">
        <h2 id="event-dialog-title">{titles[type]}</h2>
        <button className="icon-button" type="button" aria-label="Close dialog" disabled={busy} onClick={onClose} autoFocus={cancellation}>×</button>
      </div>
      <form onSubmit={submit} aria-busy={busy}>
        <fieldset disabled={busy}>
          {(type === 'create' || type === 'edit') && (
            <div className="event-fields">
              <Field label="Event name" name="name"><input id="name" name="name" defaultValue={event?.name} required autoFocus /></Field>
              <Field label="Event code" name="code"><input id="code" name="code" defaultValue={event?.code} placeholder="e.g. JAZZ-101" required /></Field>
              <Field label="Venue" name="venue"><input id="venue" name="venue" defaultValue={event?.venue} required /></Field>
              <Field label="Category" name="category"><input id="category" name="category" defaultValue={event?.category} required /></Field>
              <Field label="Start date and time" name="startsAt">
                <input id="startsAt" name="startsAt" type="datetime-local" defaultValue={originalStart} aria-describedby="event-time-zone" required />
                <small id="event-time-zone">Time zone · {timeZone}</small>
              </Field>
              <Field label="Ticket price (₹)" name="price"><input id="price" name="price" inputMode="decimal" placeholder="0.00" defaultValue={event ? priceInput(event.ticketPricePaise) : undefined} required /></Field>
              {type === 'create' && (
                <Field label="Available tickets" name="tickets"><input id="tickets" name="tickets" type="number" min={0} max={maxTickets} step={1} required /></Field>
              )}
            </div>
          )}
          {type === 'add' && event && (
            <>
              <p className="dialog-copy"><strong>{event.name}</strong> has {event.availableSeats.toLocaleString()} tickets available.</p>
              <Field label="Tickets to add" name="tickets"><input id="tickets" name="tickets" type="number" min={1} max={ticketRoom} step={1} required autoFocus /></Field>
            </>
          )}
          {cancellation && event && (
            <p className="dialog-copy">Cancelling <strong>{event.name}</strong> will also cancel all confirmed bookings. This action is permanent.</p>
          )}
          {error && <p className="message error" role="alert">{error}</p>}
          <div className="dialog-actions">
            <button className="quiet-button" type="button" onClick={onClose}>{cancellation ? 'Keep event' : 'Close'}</button>
            <button className={cancellation ? 'danger-button' : 'primary'} type="submit" disabled={unconfirmed}>{busy ? 'Working…' : submitLabels[type]}</button>
          </div>
        </fieldset>
      </form>
    </dialog>
  );
}
