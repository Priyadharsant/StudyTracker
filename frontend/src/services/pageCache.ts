const pageCache = new Map<string, unknown>();

export function getPageCache<T>(key: string): T | undefined {
  return pageCache.get(key) as T | undefined;
}

export function setPageCache<T>(key: string, value: T): void {
  pageCache.set(key, value);
}
