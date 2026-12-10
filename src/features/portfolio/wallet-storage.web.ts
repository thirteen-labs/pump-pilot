import type { PaperWalletStore } from './wallet';

export const paperWalletStore: PaperWalletStore = {
  getItem: (key) => {
    if (typeof window === 'undefined') {
      throw new Error('Browser storage is not available during server rendering');
    }
    return window.localStorage.getItem(key);
  },
  setItem: (key, value) => {
    if (typeof window === 'undefined') {
      throw new Error('Browser storage is not available');
    }
    window.localStorage.setItem(key, value);
  },
};
