// Tiny pub/sub store for session and shared lookup data.
const state = { session: null, catalog: null };
const listeners = new Set();
let catalogPromise = null;

export const store = {
  get: () => state,
  set(patch) { Object.assign(state, patch); listeners.forEach(fn => fn(state)); },
  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  user: () => state.session?.user || null
};

export async function loadCatalog(api, { force = false } = {}) {
  if (!force && state.catalog) return state.catalog;
  if (!force && catalogPromise) return catalogPromise;
  catalogPromise = api("/api/catalog").then(c => { store.set({ catalog: c }); return c; }).finally(() => { catalogPromise = null; });
  return catalogPromise;
}
export const invalidateCatalog = () => { state.catalog = null; };
