import { loadStorage, saveStorage } from "./native";

export type StorageArea = "local" | "sync" | "session";
type Values = Map<string, string>;
export type StorageChanges = Record<string, { oldValue?: unknown; newValue?: unknown }>;

type OnChange = (area: StorageArea, changes: StorageChanges) => void;
type StorageFile = {
  load: () => Promise<string | null>;
  save: (text: string) => Promise<void>;
};

const SAVE_AFTER_MS = 700;

/**
 * The extension's chrome.storage for everything of Subling's in Harbor: one store, values kept as
 * the JSON text its own code wrote. Same file format as Subling's Mac app.
 */
export class SublingStorage {
  private areas: Record<StorageArea, Values> = {
    local: new Map(),
    sync: new Map(),
    session: new Map(),
  };
  private timer: ReturnType<typeof setTimeout> | null = null;
  private loadedOnce: Promise<void> | null = null;
  private canSave = false;

  private onChange: OnChange;
  private io: StorageFile;

  constructor(onChange: OnChange, io: StorageFile = { load: loadStorage, save: saveStorage }) {
    this.onChange = onChange;
    this.io = io;
  }

  ready(): Promise<void> {
    this.loadedOnce ??= this.io.load().then((text) => {
      const saved = text
        ? (JSON.parse(text) as Partial<Record<StorageArea, Record<string, string>>>)
        : {};
      for (const area of ["local", "sync"] as const) {
        this.areas[area] = new Map(Object.entries(saved[area] ?? {}));
      }
      // A file that could not be read is never written over.
      this.canSave = true;
    });
    return this.loadedOnce;
  }

  /** `{ "key": <value> }` as JSON text. */
  read(area: StorageArea, keys: string[] | null): string {
    const values = this.areas[area];
    const parts: string[] = [];
    for (const key of keys ?? values.keys()) {
      const value = values.get(key);
      if (value !== undefined) parts.push(`${JSON.stringify(key)}:${value}`);
    }
    return `{${parts.join(",")}}`;
  }

  keys(area: StorageArea): string[] {
    return [...this.areas[area].keys()];
  }

  write(area: StorageArea, items: Record<string, string>): void {
    const changes: StorageChanges = {};
    for (const [key, value] of Object.entries(items)) {
      const old = this.areas[area].get(key);
      if (old === value) continue;
      this.areas[area].set(key, value);
      changes[key] = { newValue: JSON.parse(value) };
      if (old !== undefined) changes[key].oldValue = JSON.parse(old);
    }
    this.changed(area, changes);
  }

  remove(area: StorageArea, keys: string[]): void {
    const changes: StorageChanges = {};
    for (const key of keys) {
      const old = this.areas[area].get(key);
      if (old === undefined) continue;
      this.areas[area].delete(key);
      changes[key] = { oldValue: JSON.parse(old) };
    }
    this.changed(area, changes);
  }

  private changed(area: StorageArea, changes: StorageChanges): void {
    if (Object.keys(changes).length === 0) return;
    if (area !== "session") {
      if (this.timer) clearTimeout(this.timer);
      this.timer = setTimeout(() => void this.flush(), SAVE_AFTER_MS);
    }
    this.onChange(area, changes);
  }

  async flush(): Promise<void> {
    if (!this.timer) return;
    clearTimeout(this.timer);
    this.timer = null;
    if (!this.canSave) return;
    const { local, sync } = this.areas;
    await this.io.save(
      JSON.stringify({ local: Object.fromEntries(local), sync: Object.fromEntries(sync) }),
    );
  }
}
