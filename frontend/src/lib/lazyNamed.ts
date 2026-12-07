import { lazy, ComponentType } from 'react';

/** Wraps dynamic ESM named exports for React.lazy route-level code splitting. */
export function lazyNamed<T extends Record<string, any>, K extends keyof T>(
  loader: () => Promise<T>,
  name: K
) {
  return lazy(async () => {
    const mod = await loader();
    return { default: mod[name] as ComponentType<any> };
  });
}
