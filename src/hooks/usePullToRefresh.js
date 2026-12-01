import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Pull down at the top of a list to refresh it.
 * The page itself scrolls (not the list), so a pull only starts when the page is at the top;
 * otherwise scrolling back up through a long list would trigger a refresh.
 */
export function usePullToRefresh(onRefresh, threshold = 80) {
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const [element, setElement] = useState(null);
  const startY = useRef(null);
  const distance = useRef(0);
  const refreshing = useRef(false);
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  // A callback ref, so the listeners attach even when the list renders after a loading screen
  const scrollableRef = useCallback((node) => setElement(node), []);

  useEffect(() => {
    if (!element) return;

    const pageScroll = () => (document.scrollingElement ? document.scrollingElement.scrollTop : window.scrollY);
    const atTop = () => element.scrollTop <= 0 && pageScroll() <= 0;
    const setDistance = (value) => {
      distance.current = value;
      setPullDistance(value);
    };

    const handleTouchStart = (e) => {
      startY.current = atTop() ? e.touches[0].clientY : null;
    };

    const handleTouchMove = (e) => {
      if (startY.current === null) return;
      if (!atTop()) {
        startY.current = null;
        setDistance(0);
        return;
      }
      const pulled = Math.max(0, e.touches[0].clientY - startY.current);
      setDistance(Math.min(pulled, threshold * 1.5));
    };

    const handleTouchEnd = async () => {
      const pulled = distance.current;
      startY.current = null;
      setDistance(0);
      if (pulled >= threshold && !refreshing.current) {
        refreshing.current = true;
        setIsRefreshing(true);
        try {
          await onRefreshRef.current?.();
        } finally {
          refreshing.current = false;
          setIsRefreshing(false);
        }
      }
    };

    element.addEventListener('touchstart', handleTouchStart, { passive: true });
    element.addEventListener('touchmove', handleTouchMove, { passive: true });
    element.addEventListener('touchend', handleTouchEnd);
    element.addEventListener('touchcancel', handleTouchEnd);

    return () => {
      element.removeEventListener('touchstart', handleTouchStart);
      element.removeEventListener('touchmove', handleTouchMove);
      element.removeEventListener('touchend', handleTouchEnd);
      element.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, [element, threshold]);

  return { scrollableRef, isRefreshing, pullDistance, threshold };
}
