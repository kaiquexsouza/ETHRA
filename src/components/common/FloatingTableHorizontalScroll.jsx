import { useEffect, useRef, useState } from 'react';
import { isScrollableTableContainer, visibleTableScore } from '@/lib/tableHorizontalScroll';

const EMPTY = { visible: false, left: 0, width: 0, contentWidth: 0 };

export default function FloatingTableHorizontalScroll() {
  const [bar, setBar] = useState(EMPTY);
  const proxyRef = useRef(null);
  const targetRef = useRef(null);
  const frameRef = useRef(0);
  const syncingRef = useRef(false);

  useEffect(() => {
    const update = () => {
      frameRef.current = 0;
      const viewportHeight = window.innerHeight;
      const openDialog = document.querySelector('[role="dialog"][data-state="open"]');
      const containers = Array.from(document.querySelectorAll('.overflow-x-auto')).filter(
        (element) => (openDialog ? openDialog.contains(element) : true),
      );
      const candidates = containers
        .filter(isScrollableTableContainer)
        .map((element) => {
          const rect = element.getBoundingClientRect();
          return {
            element,
            rect,
            score: visibleTableScore(rect, viewportHeight),
          };
        })
        .filter((item) => item.score > 0)
        .sort((a, b) => b.score - a.score);

      const active = candidates[0];
      if (!active) {
        targetRef.current = null;
        setBar((current) => (current.visible ? EMPTY : current));
        return;
      }

      targetRef.current = active.element;
      const horizontalPadding = 8;
      const left = Math.max(horizontalPadding, active.rect.left);
      const right = Math.min(window.innerWidth - horizontalPadding, active.rect.right);
      const width = Math.max(0, right - left);

      const next = {
        visible: width > 120,
        left,
        width,
        contentWidth: active.element.scrollWidth,
      };
      setBar((current) =>
        current.visible === next.visible &&
        current.left === next.left &&
        current.width === next.width &&
        current.contentWidth === next.contentWidth
          ? current
          : next,
      );

      window.requestAnimationFrame(() => {
        if (proxyRef.current && targetRef.current === active.element) {
          syncingRef.current = true;
          proxyRef.current.scrollLeft = active.element.scrollLeft;
          syncingRef.current = false;
        }
      });
    };

    const schedule = () => {
      if (frameRef.current) return;
      frameRef.current = window.requestAnimationFrame(update);
    };

    const onScroll = (event) => {
      if (event.target === targetRef.current && proxyRef.current && !syncingRef.current) {
        syncingRef.current = true;
        proxyRef.current.scrollLeft = targetRef.current.scrollLeft;
        syncingRef.current = false;
      }
      schedule();
    };

    window.addEventListener('resize', schedule, { passive: true });
    window.addEventListener('scroll', schedule, { passive: true });
    document.addEventListener('scroll', onScroll, true);

    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });

    update();

    return () => {
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule);
      document.removeEventListener('scroll', onScroll, true);
      observer.disconnect();
      if (frameRef.current) window.cancelAnimationFrame(frameRef.current);
    };
  }, []);

  if (!bar.visible) return null;

  return (
    <div
      className="ethra-floating-x-shell print:hidden"
      style={{ left: bar.left, width: bar.width }}
      aria-hidden="false"
    >
      <div
        ref={proxyRef}
        className="ethra-floating-x-scroll"
        role="region"
        aria-label="Rolagem horizontal da tabela visível"
        tabIndex={0}
        onScroll={(event) => {
          if (syncingRef.current || !targetRef.current) return;
          syncingRef.current = true;
          targetRef.current.scrollLeft = event.currentTarget.scrollLeft;
          syncingRef.current = false;
        }}
      >
        <div style={{ width: bar.contentWidth, height: 1 }} />
      </div>
    </div>
  );
}
