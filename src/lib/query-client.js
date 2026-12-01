import { QueryClient } from '@tanstack/react-query';

// networkMode 'always': screens read and write through the offline store, which answers from
// the phone when there is no signal, so queries and saves must run even when the phone reports
// that it is offline (by default React Query pauses them).
export const queryClientInstance = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
      networkMode: 'always',
    },
    mutations: {
      networkMode: 'always',
    },
  },
});
