// One clock per seat. The order stays fixed while playing, even when a player is renamed.
export interface Bank {
  limit: number;
  left: number;
  turns: number;
  since?: number;
  held?: boolean; // Paused by Pause all, so Resume knows which ones to restart.
  dismissed?: boolean;
}

export function newBank(minutes: number): Bank {
  const limit = minutes * 60000;
  return { limit, left: limit, turns: 0 };
}

export const remaining = (bank: Bank, now: number) => bank.since === undefined
  ? bank.left : Math.max(0, bank.left - Math.max(0, now - bank.since));

export function stop(bank: Bank, now: number, hold = false): Bank {
  if (bank.since === undefined) return bank;
  const left = remaining(bank, now);
  return { ...bank, left, since: undefined, held: hold && left > 0 };
}

function run(bank: Bank, now: number): Bank {
  if (!bank.left || bank.since !== undefined) return bank;
  return { ...bank, since: now, held: false, turns: bank.held ? bank.turns : Math.min(1000, bank.turns + 1) };
}

export function tapBank(banks: Bank[], seat: number, now: number): Bank[] {
  const bank = banks[seat];
  if (!bank || !remaining(bank, now) || banks.some(b => b.held) || !banks.some(b => b.turns)) return banks;
  return banks.map((b, i) => i !== seat ? b : b.since === undefined ? run(b, now) : stop(b, now));
}

export function toggleAll(banks: Bank[], now: number): Bank[] {
  if (banks.some(b => b.since !== undefined && remaining(b, now))) return banks.map(b => stop(b, now, true));
  const held = banks.some(b => b.held);
  return banks.map(b => held && !b.held ? b : run(b, now));
}

export function readBanks(value: unknown, count: number, now: number, ended: boolean): Bank[] | null {
  if (!Array.isArray(value) || value.length !== count) return null;
  const banks: Bank[] = [];
  for (const b of value) {
    if (!b || !Number.isInteger(b.limit) || b.limit < 60000 || b.limit > 99 * 60000 ||
      !Number.isInteger(b.left) || b.left < 0 || b.left > b.limit ||
      !Number.isInteger(b.turns) || b.turns < 0 || b.turns > 1000) return null;
    const bank: Bank = { limit: b.limit, left: b.left, turns: b.turns };
    if (b.held === true && b.left) bank.held = true;
    else if (!ended && Number.isSafeInteger(b.since) && b.since >= 0) bank.since = Math.min(now, b.since);
    if (b.dismissed === true) bank.dismissed = true;
    banks.push(bank);
  }
  return banks;
}
