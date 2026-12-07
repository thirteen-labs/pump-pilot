import Storage from 'expo-sqlite/kv-store';

import type { AppearanceStore } from './appearance';

export const appearanceStore: AppearanceStore = {
  getItem: (key) => Storage.getItem(key),
  setItem: (key, value) => Storage.setItem(key, value),
};
