import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 2, // 2 minutes cache validity
      gcTime: 1000 * 60 * 10, // 10 minutes garbage collection time
      refetchOnWindowFocus: false, // Prevents unintended refetching on window refocus
      retry: 1, // Retry once before failing
    },
    mutations: {
      retry: 0,
    },
  },
});
