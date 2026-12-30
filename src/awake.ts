// Keeping the screen on while a timer runs. The hourglass and a timed game share it, so there's never more than one.

const wanted = new Set<string>(); // who wants it on
let asking = false;
let refused = false; // Then it isn't asked again until they do something with a timer, or come back.
let lock: WakeLockSentinel | null = null;

/** Not every browser can, and a phone that's low on power may refuse. */
export async function keepScreenOn(who: 'timer' | 'game', on: boolean) {
  if (on) wanted.add(who);
  else wanted.delete(who);
  if (!wanted.size) {
    lock?.release().catch(() => {});
    lock = null;
  } else if (!asking && !refused && (!lock || lock.released)) {
    asking = true;
    try {
      lock = await navigator.wakeLock.request('screen');
      if (!wanted.size) void keepScreenOn(who, false); // It stopped meanwhile.
    } catch {
      refused = true; // Then it turns off like it always does.
    }
    asking = false;
  }
}

export const askAgain = () => { refused = false; };
