import { useQuery } from '@tanstack/react-query';
import { useSession } from '@/services/session';
import { api } from './index';

// TanStack Query hooks over GymHubApi. Query keys include the user id so switching users
// (dev menu) never shows another user's data.

export const queryKeys = {
  me: (userId: string | undefined) => ['me', userId] as const,
  bookings: (userId: string | undefined, scope: 'upcoming' | 'past') =>
    ['bookings', userId, scope] as const,
};

export function useMe() {
  const userId = useSession((s) => s.session?.userId);
  return useQuery({
    queryKey: queryKeys.me(userId),
    queryFn: () => api.getMe(),
    enabled: !!userId,
  });
}

export function useUpcomingBookings() {
  const userId = useSession((s) => s.session?.userId);
  return useQuery({
    queryKey: queryKeys.bookings(userId, 'upcoming'),
    queryFn: () => api.listBookings({ scope: 'upcoming' }),
    enabled: !!userId,
  });
}
