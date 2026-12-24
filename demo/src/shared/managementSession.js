// FC requires Basic authentication on every call. Keep a short-lived, encrypted
// copy only for re-entry. This is a convenience for a trusted browser, not a
// server session: scripts running on the same origin can also use the key.
const defaultLifetime = 30 * 60 * 1000;
const encoder = new TextEncoder();
const timers = new Map();

function transact(action) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('uu.management.v1', 1);
    let expired = false;
    const timer = setTimeout(() => {
      expired = true;
      reject(new Error('登录缓存读取超时'));
    }, 4000);
    const done = value => { clearTimeout(timer); resolve(value); };
    const fail = error => { expired = true; clearTimeout(timer); reject(error); };
    request.onupgradeneeded = () => request.result.createObjectStore('logins');
    request.onerror = () => fail(request.error);
    request.onblocked = () => fail(new Error('登录缓存不可用'));
    request.onsuccess = () => {
      const db = request.result;
      if (expired) { db.close(); return; }
      try {
        const tx = db.transaction('logins', 'readwrite');
        const result = action(tx.objectStore('logins'));
        tx.oncomplete = () => done(result?.result);
        tx.onabort = () => fail(tx.error);
      } catch (error) { fail(error); }
      finally { db.close(); }
    };
  });
}

function valid(expires, lifetime) {
  const remaining = expires - Date.now();
  return Number.isSafeInteger(expires) && remaining > 0 && remaining <= lifetime;
}

// Compare inside the transaction so a timer or rejected request from another
// tab cannot erase a later login.
async function remove(scope, id) {
  try {
    await transact(store => {
      const read = store.get(scope);
      read.onsuccess = () => {
        if (!id || read.result?.id === id) store.delete(scope);
      };
    });
  } catch { /* Storage may be blocked. Manual login still works. */ }
}

function schedule(scope, { expires, id }) {
  clearTimeout(timers.get(scope));
  const timer = setTimeout(() => {
    timers.delete(scope);
    void remove(scope, id);
  }, Math.max(0, expires - Date.now()));
  timers.set(scope, timer);
}

function params(scope, { expires, iv, id }) {
  return { name: 'AES-GCM', iv, additionalData: encoder.encode(JSON.stringify([scope, expires, id])) };
}

export function managementCache(endpoint, user, lifetime = defaultLifetime) {
  if (!endpoint) return null;
  const scope = JSON.stringify([endpoint, user]);
  return {
    async remember(password) {
      if (!password) return;
      try {
        const entry = {
          id: crypto.randomUUID(), expires: Date.now() + lifetime, iv: crypto.getRandomValues(new Uint8Array(12)),
          key: await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']),
        };
        entry.data = await crypto.subtle.encrypt(params(scope, entry), entry.key, encoder.encode(password));
        await transact(store => store.put(entry, scope));
        schedule(scope, entry);
      } catch { /* Never fall back to plaintext. */ }
    },
    async read() {
      let entry;
      try {
        entry = await transact(store => store.get(scope));
        if (!entry) return null;
        if (valid(entry.expires, lifetime)) {
          const bytes = await crypto.subtle.decrypt(params(scope, entry), entry.key, entry.data);
          if (valid(entry.expires, lifetime)) {
            schedule(scope, entry);
            return { id: entry.id, password: new TextDecoder().decode(bytes) };
          }
        }
      } catch { /* Missing storage, incompatible keys and corrupt entries fail closed. */ }
      if (entry) await remove(scope, entry.id);
      return null;
    },
    forget: id => remove(scope, id),
  };
}
