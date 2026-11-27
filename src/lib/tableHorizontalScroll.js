export function isScrollableTableContainer(element) {
  return Boolean(
    element &&
      element.querySelector?.('table') &&
      Number(element.scrollWidth || 0) > Number(element.clientWidth || 0) + 4,
  );
}

export function visibleTableScore(rect, viewportHeight, topOffset = 64) {
  if (!rect || rect.width <= 0 || rect.height <= 0) return 0;
  const top = Math.max(rect.top, topOffset);
  const bottom = Math.min(rect.bottom, viewportHeight - 20);
  const visibleHeight = Math.max(0, bottom - top);
  if (!visibleHeight) return 0;
  return visibleHeight * Math.min(rect.width, 1400);
}
