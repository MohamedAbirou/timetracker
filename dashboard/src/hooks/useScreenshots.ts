import { getScreenshots } from "@/api/screenshots.api";
import { useAuthStore } from "@/store/useAuthStore";
import { useDateStore } from "@/store/useDateStore";
import { useInfiniteQuery } from "@tanstack/react-query";

const PAGE_SIZE = 30;

/**
 * Infinite-scrolling screenshots query.
 * Date range comes from the global useDateStore.
 * Call fetchNextPage() to load more (via IntersectionObserver).
 */
export function useScreenshots(params?: { userId?: number }) {
  const { startDate, endDate } = useDateStore();

  const currentOrgId = useAuthStore((s) => s.currentOrgId);

  return useInfiniteQuery({
    queryKey: [
      "screenshots",
      { startDate, endDate, userId: params?.userId, currentOrgId },
    ],
    queryFn: ({ pageParam }) =>
      getScreenshots({
        startDate,
        endDate,
        userId: params?.userId,
        limit: PAGE_SIZE,
        offset: pageParam as number,
      }),
    initialPageParam: 0,
    getNextPageParam: (lastPage) =>
      lastPage.pagination.hasMore
        ? lastPage.pagination.offset + lastPage.pagination.limit
        : undefined,
    staleTime: 30_000,
  });
}
