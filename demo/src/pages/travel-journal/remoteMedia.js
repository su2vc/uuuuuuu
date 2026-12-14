// This class is only constructed from the verified cloud manifest. Imports
// cannot inject URLs or masquerade as already uploaded objects.
export class RemoteMedia {
  constructor({ hash, type, size }, sign) {
    if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash) || !Number.isSafeInteger(size) || size <= 0) {
      throw new Error('云端影像引用无效。');
    }
    this.hash = hash;
    this.type = type;
    this.size = size;
    this.#sign = sign;
  }
  #sign;
  #pending;
  #expires = 0;
  url() {
    if (!this.#pending || this.#expires <= Date.now()) {
      this.#expires = Date.now() + 240000;
      this.#pending = this.#sign(this.hash).catch(error => { this.#pending = null; throw error; });
    }
    return this.#pending;
  }
}

// Sign only images that actually come into view. Map markers use native DOM,
// while the diary and editor bind the same behavior through a React ref.
export function bindImage(element, source) {
  if (!element || !source) return;
  if (!(source instanceof RemoteMedia)) {
    element.src = source;
    return;
  }
  let active = true;
  const load = () => {
    observer?.disconnect();
    source.url().then(url => { if (active) element.src = url; })
      .catch(() => { if (active) element.alt = '影像暂时无法加载'; });
  };
  const observer = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
    if (entries.some(item => item.isIntersecting)) load();
  }, { rootMargin: '120px' }) : null;
  if (observer) observer.observe(element);
  else load();
  return () => { active = false; observer?.disconnect(); element.removeAttribute('src'); };
}
