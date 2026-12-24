// The fragment selects the opening instant without changing the signed HTTP request.
export const openingFrameURL = url => `${url.split('#')[0]}#t=0.001`;
export const needsNativePreview = photo => Boolean(photo?.blob && (photo.pendingPoster || photo.poster?.hash === 'e455eed02aa8d9386af3578b09ab73f178006af4e45aae4f06687be4c649b5a3'));
