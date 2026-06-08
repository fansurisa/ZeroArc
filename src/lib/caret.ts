// Compute the pixel coordinates of the text caret inside a <textarea>.
// Uses the well-known mirror-div technique: render a hidden div with the
// same typographic styles as the textarea, put the text up to the caret in
// it, and measure where a marker span lands.

const MIRROR_PROPS = [
  "boxSizing",
  "width",
  "height",
  "overflowX",
  "overflowY",
  "borderTopWidth",
  "borderRightWidth",
  "borderBottomWidth",
  "borderLeftWidth",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "fontStyle",
  "fontVariant",
  "fontWeight",
  "fontStretch",
  "fontSize",
  "lineHeight",
  "fontFamily",
  "textAlign",
  "textTransform",
  "textIndent",
  "letterSpacing",
  "wordSpacing",
  "tabSize",
  "whiteSpace",
  "wordWrap",
] as const;

export type CaretCoords = { top: number; left: number; height: number };

// Coordinates relative to the textarea's own padding box (before scroll).
export function getCaretCoordinates(
  el: HTMLTextAreaElement,
  position: number
): CaretCoords {
  const div = document.createElement("div");
  const computed = getComputedStyle(el);
  const style = div.style;

  style.position = "absolute";
  style.visibility = "hidden";
  style.whiteSpace = "pre-wrap";
  style.wordWrap = "break-word";

  for (const prop of MIRROR_PROPS) {
    (style as unknown as Record<string, string>)[prop] = computed[prop];
  }

  div.textContent = el.value.substring(0, position);

  const span = document.createElement("span");
  // The non-empty content guarantees the span has measurable layout.
  span.textContent = el.value.substring(position) || ".";
  div.appendChild(span);

  document.body.appendChild(div);
  const coords: CaretCoords = {
    top: span.offsetTop + parseInt(computed.borderTopWidth || "0", 10),
    left: span.offsetLeft + parseInt(computed.borderLeftWidth || "0", 10),
    height: parseInt(computed.lineHeight || "16", 10) || 16,
  };
  document.body.removeChild(div);

  return coords;
}

// Viewport coordinates of the caret line, placed just below the caret.
export function caretViewportPos(
  el: HTMLTextAreaElement,
  position: number
): { x: number; y: number } {
  const c = getCaretCoordinates(el, position);
  const rect = el.getBoundingClientRect();
  return {
    x: rect.left + c.left - el.scrollLeft,
    y: rect.top + c.top - el.scrollTop + c.height + 4,
  };
}
