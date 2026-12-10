import Storage from 'expo-sqlite/kv-store';

import type { PaperWalletStore } from './wallet';

export const paperWalletStore: PaperWalletStore = {
  getItem: (key) => Storage.getItem(key),
  setItem: (key, value) => Storage.setItem(key, value),
};
