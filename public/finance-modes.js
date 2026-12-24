export function incomeMatchesMode(row, mode) {
  const bankSettlement = row.paymentMethod === 'card' && row.id.startsWith('BBVA-TPV-');
  return bankSettlement || (mode === 'all' && row.paymentMethod === 'cash');
}

export function expenseTotalsForPeriod(expenses, inPeriod) {
  let documented = 0;
  let paid = 0;
  for (const row of expenses) {
    if (row.archived) continue;
    if (inPeriod(row.date)) documented += row.totalCents;
    if (row.paymentStatus === 'paid' && inPeriod(row.paidDate)) paid += row.totalCents;
  }
  return { documented, paid };
}
