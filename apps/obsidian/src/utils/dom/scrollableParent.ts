export function getScrollableParent(el: Element): HTMLElement | null {
  const view = el.ownerDocument.defaultView;
  let node: HTMLElement | null = el.parentElement;
  while (node) {
    const overflowY = (view?.getComputedStyle(node) ?? getComputedStyle(node)).overflowY;
    if (overflowY === "auto" || overflowY === "scroll") return node;
    node = node.parentElement;
  }
  return null;
}
