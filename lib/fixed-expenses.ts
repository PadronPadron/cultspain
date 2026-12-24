import {database, now, one, stmt} from './store';

export async function registerMonthlyRent(clock = new Date()) {
  const setting = await one("SELECT value FROM settings WHERE key='monthly_rent'");
  if (!setting) return;
  const {startDate, amountCents} = JSON.parse(setting.value);
  if (!/^\d{4}-\d{2}-01$/.test(startDate) || !Number.isSafeInteger(amountCents) || amountCents <= 0) return;

  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone:'Europe/Madrid', year:'numeric', month:'2-digit',
  }).format(clock).slice(0,7) + '-01';
  if (date < startDate) return;

  const key = 'fixed-rent-' + date;
  const stamp = now();
  await database().batch([
    stmt(`INSERT INTO expenses(id,created_at,updated_at,date,category,description,quantity,unit,price_cents,net_cents,tax_cents,total_cents,payment_status)
      SELECT ?,?,?,?,'Alquiler','Alquiler mensual del salón',1,'mes',?,?,0,?,'unpaid'
      WHERE NOT EXISTS (SELECT 1 FROM expenses WHERE id=? OR (date=? AND category='Alquiler' AND total_cents=?))
      ON CONFLICT(id) DO NOTHING`, [key,stamp,stamp,date,amountCents,amountCents,amountCents,key,date,amountCents]),
    stmt(`INSERT INTO audit_log(id,at,actor,entity_type,entity_id,action,after_json)
      SELECT ?,?,'fixed-expenses','expenses',?,'create',? WHERE changes()=1`,
    ['audit-'+key,stamp,key,JSON.stringify({date,category:'Alquiler',totalCents:amountCents,paymentStatus:'unpaid'})])
  ]);
}
