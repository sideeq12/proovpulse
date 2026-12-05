export const MAX_JOB_PHOTOS = 10;
const uuid = value => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value);
export function prepareJobPhotos(data) {
  // Accept old clients while all existing two-image jobs keep their URLs.
  const input = data.photos === undefined
    ? ['before', 'after'].map(group => ({ id: crypto.randomUUID(), group, image: data[group] }))
    : data.photos;
  if (!Array.isArray(input) || input.length < 2 || input.length > MAX_JOB_PHOTOS) return { error: 'Add between 2 and 10 photos in total, with at least one before and one after.' };
  const ids = new Set();
  for (const photo of input) {
    if (!photo || !uuid(photo.id) || ids.has(photo.id) || !['before', 'after'].includes(photo.group)) return { error: 'Each photo needs a unique ID and a Before or After tag.' };
    if (typeof photo.image !== 'string' || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photo.image) || photo.image.length > 2000000) return { error: 'Each photo must be a JPEG under 1.5 MB after compression.' };
    ids.add(photo.id);
  }
  const first = group => input.find(photo => photo.group === group)?.id;
  if (!first('before') || !first('after')) return { error: 'Add at least one before photo and one after photo.' };
  const featured = data.featured === undefined ? { before: first('before'), after: first('after') } : data.featured;
  if (!featured || !['before', 'after'].every(group => input.some(photo => photo.id === featured[group] && photo.group === group))) return { error: 'Choose one before and one after photo for the comparison slider.' };
  return { photos: input, featured: { before: featured.before, after: featured.after } };
}
export function jobPhotoMetadata(cardId, photos) {
  return photos.map(({ id, group }) => ({ id, group, url: '/media/' + cardId + '/photos/' + id + '.jpg' }));
}
export function photoStorageKey(card, selector) {
  if (!card.photos?.length) return ['before', 'after'].includes(selector) ? 'images/' + card.id + '/' + selector : null;
  const id = ['before', 'after'].includes(selector) ? card.featured?.[selector] : selector;
  return card.photos.some(photo => photo.id === id) ? 'images/' + card.id + '/' + id : null;
}
export function jobPhotoKeys(card) {
  return card.photos?.length ? card.photos.map(photo => 'images/' + card.id + '/' + photo.id) : ['images/' + card.id + '/before', 'images/' + card.id + '/after'];
}
