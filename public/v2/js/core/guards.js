// A page registers a leave guard while it holds unsaved local edits (forms, availability grid).
let current = null;
export const guards = {
  set(guard) { current = guard; },
  clear() { current = null; },
  isDirty: () => Boolean(current?.isDirty()),
  message: () => current?.message || "You have unsaved changes on this page. They will be lost if you leave."
};
