import type { AppearanceStore } from './appearance';

export const appearanceStore: AppearanceStore = {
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
