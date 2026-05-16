// Global singleton token store
if (!globalThis._tokenStore) {
  globalThis._tokenStore = new Map();
}
export const tokenStore = globalThis._tokenStore;