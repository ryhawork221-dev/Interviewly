// Positive/negative keyword highlighting on the current page.

const HIGHLIGHT_CLASS_NEGATIVE = "interviewly-highlight-negative";
const HIGHLIGHT_CLASS_POSITIVE = "interviewly-highlight-positive";

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function clearHighlights(): void {
  document.querySelectorAll(`.${HIGHLIGHT_CLASS_NEGATIVE}, .${HIGHLIGHT_CLASS_POSITIVE}`).forEach((el) => {
    const parent = el.parentNode;
    if (!parent) return;
    const text = document.createTextNode(el.textContent ?? "");
    parent.replaceChild(text, el);
    parent.normalize();
  });
}

function wrapMatchesInTextNode(
  textNode: Text,
  regex: RegExp,
  className: string,
  backgroundColor: string
): void {
  const text = textNode.textContent ?? "";
  const matches: { index: number; length: number }[] = [];
  let m: RegExpExecArray | null;
  const re = new RegExp(regex.source, "gi");
  while ((m = re.exec(text)) !== null) {
    matches.push({ index: m.index, length: m[0].length });
  }
  if (matches.length === 0) return;
  const parent = textNode.parentNode;
  if (!parent || parent instanceof HTMLScriptElement || parent instanceof HTMLStyleElement) return;
  const frag = document.createDocumentFragment();
  let lastEnd = 0;
  for (const { index, length } of matches) {
    if (index > lastEnd) {
      frag.appendChild(document.createTextNode(text.slice(lastEnd, index)));
    }
    const span = document.createElement("span");
    span.className = className;
    span.style.backgroundColor = backgroundColor;
    span.textContent = text.slice(index, index + length);
    frag.appendChild(span);
    lastEnd = index + length;
  }
  if (lastEnd < text.length) {
    frag.appendChild(document.createTextNode(text.slice(lastEnd)));
  }
  parent.replaceChild(frag, textNode);
}

export function highlightPage(
  negativeKeywords: string[],
  positiveKeywords: string[]
): { negativeCount: number; positiveCount: number } {
  clearHighlights();
  const negFiltered = negativeKeywords.map((k) => k.trim().toLowerCase()).filter(Boolean);
  const posFiltered = positiveKeywords.map((k) => k.trim().toLowerCase()).filter(Boolean);
  if (negFiltered.length === 0 && posFiltered.length === 0) {
    return { negativeCount: 0, positiveCount: 0 };
  }

  const negRegex = negFiltered.length > 0 ? new RegExp(negFiltered.map(escapeRegex).join("|"), "gi") : null;
  const posRegex = posFiltered.length > 0 ? new RegExp(posFiltered.map(escapeRegex).join("|"), "gi") : null;

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const p = node.parentElement;
      if (!p) return NodeFilter.FILTER_REJECT;
      if (p.closest("script, style, noscript") || p.closest(`.${HIGHLIGHT_CLASS_NEGATIVE}, .${HIGHLIGHT_CLASS_POSITIVE}`)) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  const textNodes: Text[] = [];
  let n: Node | null;
  while ((n = walker.nextNode()) !== null) {
    if (n.textContent && n.textContent.trim().length > 0) textNodes.push(n as Text);
  }

  for (const textNode of textNodes) {
    if (negRegex) {
      wrapMatchesInTextNode(textNode, negRegex, HIGHLIGHT_CLASS_NEGATIVE, "rgba(220, 38, 38, 0.35)");
    }
  }

  const textNodesAfterNeg: Text[] = [];
  const walker2 = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const p = node.parentElement;
      if (!p) return NodeFilter.FILTER_REJECT;
      if (p.closest("script, style, noscript") || p.closest(`.${HIGHLIGHT_CLASS_NEGATIVE}`)) {
        return NodeFilter.FILTER_REJECT;
      }
      if (p.closest(`.${HIGHLIGHT_CLASS_POSITIVE}`)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  while ((n = walker2.nextNode()) !== null) {
    if (n.textContent && n.textContent.trim().length > 0) textNodesAfterNeg.push(n as Text);
  }

  for (const textNode of textNodesAfterNeg) {
    if (posRegex) {
      wrapMatchesInTextNode(textNode, posRegex, HIGHLIGHT_CLASS_POSITIVE, "rgba(22, 163, 74, 0.35)");
    }
  }

  return {
    negativeCount: document.querySelectorAll(`.${HIGHLIGHT_CLASS_NEGATIVE}`).length,
    positiveCount: document.querySelectorAll(`.${HIGHLIGHT_CLASS_POSITIVE}`).length,
  };
}
