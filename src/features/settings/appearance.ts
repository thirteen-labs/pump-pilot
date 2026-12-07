export const APPEARANCE_MODE_KEY = 'appearanceMode';

export const APPEARANCE_MODES = ['default', 'dark', 'light', 'system'] as const;

export type AppearanceMode = (typeof APPEARANCE_MODES)[number];

export const APPEARANCE_LABELS: Record<AppearanceMode, string> = {
  default: 'Default',
  dark: 'Dark',
  light: 'Light',
  system: 'System',
};

export const APPEARANCE_READ_ERROR = 'Could not load your appearance setting. Default is in use.';
export const APPEARANCE_SAVE_ERROR = 'Could not save your appearance setting. Your previous choice remains.';

export type AppearanceStore = {
  getItem(key: string): string | null | Promise<string | null>;
  setItem(key: string, value: string): void | Promise<void>;
};

export type AppearanceReadResult = {
  mode: AppearanceMode;
  failed: boolean;
};

export function isAppearanceMode(value: unknown): value is AppearanceMode {
  return (
    typeof value === 'string' && (APPEARANCE_MODES as readonly string[]).includes(value)
  );
}

export async function readAppearanceMode(
  store: AppearanceStore
): Promise<AppearanceReadResult> {
  try {
    const saved = await store.getItem(APPEARANCE_MODE_KEY);
    if (saved === null || saved === '') {
      return { mode: 'default', failed: false };
    }
    if (!isAppearanceMode(saved)) {
      return { mode: 'default', failed: true };
    }
    return { mode: saved, failed: false };
  } catch {
    return { mode: 'default', failed: true };
  }
}

export async function saveAppearanceMode(
  store: AppearanceStore,
  mode: AppearanceMode
): Promise<boolean> {
  try {
    await store.setItem(APPEARANCE_MODE_KEY, mode);
    return true;
  } catch {
    return false;
  }
}
