// This class is only constructed from the verified cloud manifest. Imports
// cannot inject URLs or masquerade as already uploaded objects.
export class RemoteMedia {
  constructor({ hash, type, size }, sign, readImage) {
    if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash) || !Number.isSafeInteger(size) || size <= 0) {
      throw new Error('照片或视频无法读取。');
    }
    this.hash = hash;
    this.type = type;
    this.size = size;
    this.#sign = sign;
    this.#readImage = readImage;
  }
  #sign;
  #readImage;
  #pending;
  #expires = 0;
  url() {
    if (!this.#pending || this.#expires <= Date.now()) {
      this.#expires = Date.now() + 240000;
      this.#pending = this.#sign(this.hash).catch(error => { this.#pending = null; throw error; });
    }
    return this.#pending;
  }
  async image() {
    const blob = await this.#readImage(this.hash);
    if (blob.size !== this.size) throw new Error('照片没有完整加载');
    return blob.type === this.type ? blob : blob.slice(0, blob.size, this.type);
  }
}

// Sign only images that actually come into view. Map markers use native DOM,
// while the diary and editor bind the same behavior through a React ref.
export function bindImage(element, source, onSourceError) {
  if (!element || !source) return;
  if (!(source instanceof RemoteMedia)) {
    element.src = source;
    return;
  }
  let active = true;
  let objectUrl;
  const originalAlt = element.alt;
  const failed = () => {
    if (active) {
      element.alt = '照片暂时打不开';
      window.addEventListener('online', load, { once: true });
    }
  };
  const load = () => {
    observer?.disconnect();
    window.removeEventListener('online', load);
    source.image().then(blob => {
      if (!active) return;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      objectUrl = URL.createObjectURL(blob);
      element.alt = originalAlt;
      element.src = objectUrl;
    }).catch(() => {
      if (!active) return;
      failed();
      onSourceError?.();
    });
  };
  element.addEventListener('error', failed);
  const observer = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
    if (entries.some(item => item.isIntersecting)) load();
  }, { rootMargin: '120px' }) : null;
  if (observer) observer.observe(element);
  else load();
  return () => {
    active = false;
    observer?.disconnect();
    window.removeEventListener('online', load);
    element.removeEventListener('error', failed);
    element.removeAttribute('src');
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  };
}
