export function validAmount(amount: number, currency: string) {
  const units = amount * (currency === 'JPY' ? 1 : 100);
  return units >= 1 && Number.isSafeInteger(Math.round(units)) && Math.abs(units - Math.round(units)) < 1e-6;
}

// Round cumulative shares, so fractional cents cannot disappear between loans.
export function splitAmount(amount: number, currency: string, shares: {id: string; weight: number}[]) {
  const factor = currency === 'JPY' ? 1 : 100;
  const units = Math.round(amount * factor);
  const total = shares.reduce((sum,item) => sum + Math.max(0,item.weight), 0);
  let used = 0, cumulative = 0;
  const parts: Record<string,number> = {};
  for (const item of shares) {
    cumulative += total ? Math.max(0,item.weight) : 1;
    const end = Math.round(units * (cumulative / (total || shares.length)));
    parts[item.id] = (end - used) / factor;
    used = end;
  }
  return parts;
}
