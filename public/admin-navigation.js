// Only navigation preferences are stored here; client and booking data stay in D1.
export function readAdminNavigation(key, views, hash, today, storage) {
 let saved;
 try { saved = JSON.parse((storage || globalThis.localStorage).getItem(key) || 'null'); } catch {}
 const view = hash.replace(/^#/, '');
 const date = saved?.agendaDate;
 const validDate = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
  && Number.isFinite(Date.parse(`${date}T12:00:00Z`))
  && new Date(`${date}T12:00:00Z`).toISOString().slice(0, 10) === date;
 return {
  view: views.includes(view) ? view : views.includes(saved?.view) ? saved.view : views[0],
  agendaDate: validDate ? date : today,
  agendaMode: saved?.agendaMode === 'list' ? 'list' : 'calendar',
 };
}
export function saveAdminNavigation(key, navigation, storage) {
 try { (storage || globalThis.localStorage).setItem(key, JSON.stringify(navigation)); } catch {}
}
