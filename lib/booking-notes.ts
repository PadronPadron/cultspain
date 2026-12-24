import {database} from './store';

let ready: Promise<unknown> | undefined;
export function ensureBookingNotes() {
  return ready ??= database().prepare(`CREATE TABLE IF NOT EXISTS booking_notes (
    booking_id TEXT PRIMARY KEY REFERENCES bookings(id) ON DELETE CASCADE,
    notes TEXT NOT NULL DEFAULT ''
  )`).run().catch(error => {
    ready = undefined;
    throw error;
  });
}
