import Storage from 'expo-sqlite/kv-store';

import type { PaperLedgerStore } from './paper-ledger';

export const paperLedgerStore: PaperLedgerStore = {
  getItem: (key) => Storage.getItem(key),
  setItem: (key, value) => Storage.setItem(key, value),
};
