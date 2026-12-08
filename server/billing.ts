export function minimumStartBalance(unlockFee: number, pricePerMinute: number) {
  return unlockFee + pricePerMinute;
}

export function elapsedFullMinutes(startedAtMs: number, nowMs: number) {
  return Math.max(0, Math.floor((nowMs - startedAtMs) / 60_000));
}

export function affordableMinutes(balance: number, dueMinutes: number, pricePerMinute: number) {
  if (!Number.isSafeInteger(balance) || balance < 0 || !Number.isSafeInteger(dueMinutes) || dueMinutes < 0 || !Number.isSafeInteger(pricePerMinute) || pricePerMinute < 1) return 0;
  return Math.min(dueMinutes, Math.floor(balance / pricePerMinute));
}

export function canPayNextMinute(balance: number, pricePerMinute: number) {
  return balance >= pricePerMinute;
}
