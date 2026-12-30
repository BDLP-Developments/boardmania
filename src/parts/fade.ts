/** Says whether there's more below in a box that scrolls, now and every time that changes. Gives back what to do to stop. */
export function followMoreBelow(box: HTMLElement, inside: Element[], say: (more: boolean) => void) {
  const update = () => say(box.scrollHeight - box.scrollTop - box.clientHeight > 2);
  const observer = new ResizeObserver(update);
  for (const part of [box, ...inside]) observer.observe(part);
  box.addEventListener('scroll', update, { passive: true });
  return () => {
    observer.disconnect();
    box.removeEventListener('scroll', update);
  };
}
