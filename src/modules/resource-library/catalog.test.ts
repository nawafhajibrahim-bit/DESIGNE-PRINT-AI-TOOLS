import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RESOURCES,
  loadResourceLibrary,
  normalizeWebUrl,
  saveResourceLibrary,
} from './catalog';

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, next: string) => { values.set(key, next); },
  };
}

describe('resource library catalog', () => {
  it('accepts HTTPS links and rejects unsafe or malformed URLs', () => {
    expect(normalizeWebUrl(' https://example.com/path ')).toBe('https://example.com/path');
    expect(normalizeWebUrl('http://example.com')).toBeNull();
    expect(normalizeWebUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeWebUrl('https://localhost')).toBeNull();
  });

  it('returns a copy of defaults for an empty or invalid local store', () => {
    const emptyStore = memoryStorage();
    expect(loadResourceLibrary(emptyStore)).toEqual(DEFAULT_RESOURCES);
    const invalidStore = memoryStorage({ 'ai-print-studio-resource-library-v2': '{not json' });
    expect(loadResourceLibrary(invalidStore)).toEqual(DEFAULT_RESOURCES);
  });

  it('persists entries locally and filters malformed saved entries', () => {
    const storage = memoryStorage();
    const entry = { ...DEFAULT_RESOURCES[0], id: 'custom-entry', builtIn: false };
    saveResourceLibrary([entry], storage);
    expect(loadResourceLibrary(storage)).toEqual([entry]);

    const mixedStorage = memoryStorage({ 'ai-print-studio-resource-library-v4': JSON.stringify([entry, { ...entry, url: 'javascript:alert(1)' }]) });
    expect(loadResourceLibrary(mixedStorage)).toEqual([entry]);
  });

  it('migrates the previous catalog without restoring removed items or overwriting edits', () => {
    const edited = { ...DEFAULT_RESOURCES.find((item) => item.id === 'pexels')!, name: 'Pexels (my label)' };
    const custom = { ...DEFAULT_RESOURCES[0], id: 'custom-entry', builtIn: false };
    const storage = memoryStorage({
      'ai-print-studio-resource-library-v1': JSON.stringify([edited, custom]),
    });

    const migrated = loadResourceLibrary(storage);
    expect(migrated.find((item) => item.id === 'pexels')?.name).toBe('Pexels (my label)');
    expect(migrated.find((item) => item.id === 'custom-entry')).toEqual(custom);
    expect(migrated.some((item) => item.id === 'microsoft-designer')).toBe(false);
    expect(migrated.some((item) => item.id === 'pixabay')).toBe(true);
    expect(migrated.some((item) => item.category === 'vectors')).toBe(true);
    expect(loadResourceLibrary(storage)).toEqual(migrated);
  });

  it('migrates a v2 library to v4 while preserving its contents', () => {
    const existing = DEFAULT_RESOURCES.filter((item) => ['cloudflare-workers-ai', 'microsoft-designer', 'pexels', 'upscayl'].includes(item.id));
    const storage = memoryStorage({ 'ai-print-studio-resource-library-v2': JSON.stringify(existing) });
    const migrated = loadResourceLibrary(storage);
    expect(migrated.some((item) => item.id === 'pixabay')).toBe(false);
    expect(migrated.map((item) => item.id)).toEqual([
      'cloudflare-workers-ai', 'microsoft-designer', 'pexels', 'upscayl',
      'svgrepo', 'heroicons', 'google-material-symbols',
      'inkscape', 'gimp', 'scribus', 'squoosh', 'pdf24', 'lucide-icons', 'undraw',
    ]);
    expect(migrated.filter((item) => item.category === 'vectors').map((item) => item.id)).toEqual([
      'svgrepo', 'heroicons', 'google-material-symbols', 'inkscape', 'lucide-icons', 'undraw',
    ]);
  });

  it('migrates a v3 library by adding only the new v4 print tools', () => {
    const existing = DEFAULT_RESOURCES.filter((item) => ['cloudflare-workers-ai', 'pexels', 'svgrepo'].includes(item.id));
    const storage = memoryStorage({ 'ai-print-studio-resource-library-v3': JSON.stringify(existing) });
    const migrated = loadResourceLibrary(storage);
    expect(migrated.map((item) => item.id)).toEqual([
      'cloudflare-workers-ai', 'pexels', 'svgrepo',
      'inkscape', 'gimp', 'scribus', 'squoosh', 'pdf24', 'lucide-icons', 'undraw',
    ]);
  });
});
