import { useEffect, type RefObject } from "react";

/**
 * Moves one shared highlight between items, so a selection change reads as the
 * same object travelling rather than two boxes blinking. The highlight is
 * placed without a transition the first time, then slides on every change.
 */
export function useActiveIndicator(
  containerRef: RefObject<HTMLElement | null>,
  indicatorRef: RefObject<HTMLElement | null>,
  activeSelector: string,
  attribute: string,
) {
  useEffect(() => {
    const container = containerRef.current;
    const indicator = indicatorRef.current;
    if (!container || !indicator) return;

    let placed = false;
    const update = () => {
      const active = container.querySelector<HTMLElement>(activeSelector);
      if (!active || active.offsetWidth === 0) {
        indicator.style.opacity = "0";
        placed = false;
        return;
      }
      // offsetLeft is relative to the nearest positioned ancestor, which may be nested
      let x = 0;
      let y = 0;
      let node: HTMLElement | null = active;
      while (node && node !== container) {
        x += node.offsetLeft;
        y += node.offsetTop;
        node = node.offsetParent as HTMLElement | null;
      }
      indicator.style.transition = placed ? "" : "none";
      indicator.style.transform = `translate(${x}px, ${y}px)`;
      indicator.style.width = `${active.offsetWidth}px`;
      indicator.style.height = `${active.offsetHeight}px`;
      indicator.style.opacity = "1";
      if (!placed) {
        void indicator.offsetWidth;
        indicator.style.transition = "";
        placed = true;
      }
    };

    update();
    const mutations = new MutationObserver(update);
    mutations.observe(container, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: [attribute],
    });
    const resize = new ResizeObserver(update);
    resize.observe(container);
    return () => {
      mutations.disconnect();
      resize.disconnect();
    };
  }, [containerRef, indicatorRef, activeSelector, attribute]);
}
