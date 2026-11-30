import { isApiError } from '@gymhub/contract';
import { QueryCache, QueryClient } from '@tanstack/react-query';
import { useSession } from '@/services/session';

export const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error) => {
      // A dead session (e.g. mock data reset) signs the user out instead of looping on errors.
      if (isApiError(error) && error.code === 'unauthorized')
        void useSession.getState().setSession(null);
    },
  }),
  defaultOptions: {
    queries: {
      retry: (count, error) =>
        count < 2 && !(isApiError(error) && !['network', 'server_error'].includes(error.code)),
      staleTime: 30_000,
    },
  },
});
