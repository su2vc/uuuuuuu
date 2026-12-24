import test from 'node:test';
import assert from 'node:assert/strict';
import { needsNativePreview, openingFrameURL } from '../src/pages/travel-journal/nativePreview.js';

test('new and legacy placeholder clips use native preview, existing poster images stay usable', () => {
  assert.equal(needsNativePreview({blob:{}, pendingPoster:true}), true);
  assert.equal(needsNativePreview({blob:{}, poster:{hash:'e455eed02aa8d9386af3578b09ab73f178006af4e45aae4f06687be4c649b5a3'}}), true);
  assert.equal(needsNativePreview({blob:{},poster:{hash:'real'}}), false);
});
test('opening frame hint preserves the entire signed request', () => {
  const url = 'https://example.test/movie?sig=a%2Bb&expires=3';
  assert.equal(openingFrameURL(url), url + '#t=0.001');
});
