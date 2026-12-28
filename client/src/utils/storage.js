function createSafeStorage(kind) {
  const testKey = kind === 'local' ? '__test_storage_ls__' : '__test_storage_ss__';
  const label = kind === 'local' ? 'localStorage' : 'sessionStorage';
  try {
    const store = kind === 'local' ? window.localStorage : window.sessionStorage;
    store.setItem(testKey, '1');
    store.removeItem(testKey);
    return store;
  } catch (e) {
    console.warn(`[Polyfill] Native window.${label} is blocked. Using memory fallback.`, e);
    const memoryStore = {};
    return {
      getItem(key) {
        return Object.prototype.hasOwnProperty.call(memoryStore, key) ? memoryStore[key] : null;
      },
      setItem(key, value) {
        memoryStore[key] = String(value);
      },
      removeItem(key) {
        delete memoryStore[key];
      },
      clear() {
        Object.keys(memoryStore).forEach((k) => delete memoryStore[k]);
      },
      key(index) {
        return Object.keys(memoryStore)[index] || null;
      },
      get length() {
        return Object.keys(memoryStore).length;
      }
    };
  }
}

export const safeLocalStorage = createSafeStorage('local');
export const safeSessionStorage = createSafeStorage('session');
