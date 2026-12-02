import { QueryClient } from '@tanstack/react-query';

// networkMode 'always': screens read and write through the offline store, which answers from
// the phone when there is no signal, so queries and saves must run even when the phone reports
// that it is offline (by default React Query pauses them).
export const queryClientInstance = new QueryClient({
  defaultOptions: {
    queries: {
      // Reads answer from the herd kept on the phone (lib/offline/store.js), which refreshes itself
      // and tells the screens when anything changed, so a screen opened again within this time
      // shows what it already has instead of reading the whole herd again.
      staleTime: 15 * 1000,
      // Many screens pass initialData: [] so they draw an empty list while loading. Counted as
      // fresh, that empty list would hold off the first read for the staleTime above; dated at 0
      // it is stale at once, so the screen still reads straight away.
      initialDataUpdatedAt: 0,
      refetchOnWindowFocus: false,
      retry: 1,
      networkMode: 'always',
    },
    mutations: {
      networkMode: 'always',
    },
  },
});
