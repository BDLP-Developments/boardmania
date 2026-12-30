// Photos of a game: making them smaller, and sending them.

import { addressOf, isOpen, page, request, theGroup, theGroupId } from './group.ts';
import { ownTurn } from './store.ts';
import type { Group, Photo, Play } from './types.ts';

export const MOST_PHOTOS = 6;

export const photosOf = (group: Group, play: Play) => (group.photos ?? []).filter(photo => photo.play === play.id);
export const photoUrl = (id: string) => `${addressOf(theGroupId())}/photos/${id}`;

/** Draws a smaller copy, which is quick to send and doesn't say where it was taken. Null if this browser can't open it. */
export async function shrinkPhoto(file: File): Promise<Blob | null> {
  const image = new Image();
  image.src = URL.createObjectURL(file);
  try {
    await image.decode();
    for (const [longest, quality] of [[1600, .8], [1600, .6], [1000, .6]]) {
      const scale = Math.min(1, longest / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const pen = canvas.getContext('2d')!;
      pen.fillStyle = '#fff'; // See-through parts would turn black.
      pen.fillRect(0, 0, canvas.width, canvas.height);
      pen.drawImage(image, 0, 0, canvas.width, canvas.height);
      const small = await new Promise<Blob | null>(done => { canvas.toBlob(done, 'image/jpeg', quality); });
      if (small && small.size <= 900000) return small;
    }
  } catch { /* Not a picture this browser can open. */ } finally {
    URL.revokeObjectURL(image.src);
    await ownTurn();
  }
  return null;
}

/** Sends one photo of a saved game, or takes one off without `photo`. */
export async function savePhoto(group: string, play: string, id: string, photo?: Blob) {
  const { photos } = await request<{ photos: Photo[] }>(`${addressOf(group)}/plays/${play}/photos/${id}`, photo ? 'PUT' : 'DELETE', photo);
  // The game itself is drawn again once all of them are there.
  if (isOpen(group) && page.get().group) page.set({ group: { ...theGroup(), photos: [...(theGroup().photos ?? []).filter(other => other.play !== play), ...photos] } });
}
