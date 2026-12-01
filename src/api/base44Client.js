import { createClient } from '@base44/sdk';
import { appParams } from '@/lib/app-params';

const { appId, token, functionsVersion, appBaseUrl } = appParams;

const client = createClient({
  appId,
  token,
  functionsVersion,
  serverUrl: '',
  requiresAuth: false,
  appBaseUrl
});

// list() and filter() fall back to the server's default page size when no limit is
// passed, which silently truncates a herd once it outgrows one page. Every screen
// here needs the full herd (tag lookups, duplicate checks, mother matching), so
// calls without an explicit limit get a high one.
const DEFAULT_LIMIT = 5000;

const withDefaultLimit = (handler) => new Proxy(handler, {
  get(target, prop) {
    const value = target[prop];
    if (prop === 'list') {
      return (sort, limit, ...rest) => value.call(target, sort, limit ?? DEFAULT_LIMIT, ...rest);
    }
    if (prop === 'filter') {
      return (query, sort, limit, ...rest) => value.call(target, query, sort, limit ?? DEFAULT_LIMIT, ...rest);
    }
    return typeof value === 'function' ? value.bind(target) : value;
  },
});

const entities = new Proxy({}, {
  get(_, name) {
    if (typeof name !== 'string') return undefined;
    const handler = client.entities[name];
    return handler && typeof handler === 'object' ? withDefaultLimit(handler) : handler;
  },
});

export const base44 = new Proxy(client, {
  get(target, prop) {
    return prop === 'entities' ? entities : target[prop];
  },
});
