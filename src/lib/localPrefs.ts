export interface StudioPreferences {
  defaultUnit: 'mm' | 'cm' | 'm';
  defaultProviderMode: 'auto' | 'local' | 'cloud';
  defaultImageProviderId: string;
  defaultPromptProviderId: string;
  enableTestMockProvider: boolean;
  autosaveEnabled: boolean;
}

const PREFS_KEY = 'ai_print_studio_prefs_v1';

const DEFAULT_PREFS: StudioPreferences = {
  defaultUnit: 'cm',
  defaultProviderMode: 'auto',
  defaultImageProviderId: 'auto',
  defaultPromptProviderId: 'local-rules',
  enableTestMockProvider: false,
  autosaveEnabled: true,
};

export function loadPreferences(): StudioPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_PREFS,
      ...parsed,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function savePreferences(prefs: Partial<StudioPreferences>): StudioPreferences {
  const next = { ...loadPreferences(), ...prefs };
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota issues for tiny preferences
  }
  return next;
}
