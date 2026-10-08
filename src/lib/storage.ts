import Storage from 'expo-sqlite/kv-store';

/** Synchronous key-value storage, so persisted prefs are ready on the first render (no flash of defaults). */
export const storage = {
  getItem: (key: string) => Storage.getItemSync(key),
  setItem: (key: string, value: string) => Storage.setItemSync(key, value),
  removeItem: (key: string) => {
    Storage.removeItemSync(key);
  },
};
