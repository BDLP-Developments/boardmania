import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { CloseButton, Icon, Popup } from '../parts/Popup.tsx';
import { photoUrl } from '../photos.ts';
import { closePopup, focusOn, openPopup } from '../popups.ts';
import type { Photo } from '../types.ts';

let shown: { game: string; photos: Photo[] } = { game: '', photos: [] };

export const PlayPhoto = ({ game, id, index, total }: { game: string; id: string; index: number; total: number }) => (
  <img src={photoUrl(id)} alt={`${game}, photo ${index + 1} of ${total}`} />
);

/** Shows them as large as the screen allows, starting with the one they tapped. */
export function showPhotos(game: string, photos: Photo[], index: number) {
  shown = { game, photos };
  openPopup('photo');
  focusOn('photo-strip');
  const strip = document.getElementById('photo-strip')!;
  strip.scrollLeft = index * strip.clientWidth;
}

export function Photos() {
  return <Popup id="photo" className="photo" label="Photos" corner="none">{() => <Strip {...shown} />}</Popup>;
}

/** Tapping next to the picture goes back, like tapping outside any pop-up. */
function closeOutside({ target, clientX, clientY }: MouseEvent) {
  if (!(target instanceof HTMLImageElement) || !target.naturalWidth) return;
  const box = target.getBoundingClientRect();
  const scale = Math.min(box.width / target.naturalWidth, box.height / target.naturalHeight);
  const inside = Math.abs(clientX - box.left - box.width / 2) <= target.naturalWidth * scale / 2 && Math.abs(clientY - box.top - box.height / 2) <= target.naturalHeight * scale / 2;
  if (!inside) closePopup('photo');
}

function Strip({ game, photos }: typeof shown) {
  const strip = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const photoAt = () => Math.round(strip.current!.scrollLeft / strip.current!.clientWidth);
  const look = () => { if (strip.current?.clientWidth) setAt(photoAt()); };
  const turn = (by: number) => {
    const { clientWidth } = strip.current!;
    strip.current!.scrollTo({ left: (photoAt() + by) * clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  // The arrow keys work wherever the focus is in this pop-up.
  useEffect(() => {
    const dialog = strip.current!.closest('dialog')!;
    const onKey = (event: KeyboardEvent) => {
      const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (!by) return;
      event.preventDefault();
      turn(by);
    };
    dialog.addEventListener('keydown', onKey);
    return () => dialog.removeEventListener('keydown', onKey);
  }, []);
  return (
    <>
      <CloseButton popup="photo" />
      <div ref={strip} id="photo-strip" className="photo-strip" tabIndex={0} role="group" aria-label="Photos, scroll sideways for more" onScroll={look} onClick={closeOutside}>
        {photos.map(({ id }, index) => <PlayPhoto key={id} game={game} id={id} index={index} total={photos.length} />)}
      </div>
      <button id="photo-before" className="icon-button" type="button" aria-label="Photo before" hidden={at <= 0} onClick={() => turn(-1)}><Icon path="M15 4l-8 8 8 8" /></button>
      <button id="photo-next" className="icon-button" type="button" aria-label="Next photo" hidden={at >= photos.length - 1} onClick={() => turn(1)}><Icon path="M9 4l8 8-8 8" /></button>
    </>
  );
}
