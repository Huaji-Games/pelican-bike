/**
 * Keep the mobile browser chrome in sync with the page while it is mounted.
 * The colour comes from a palette token so themes stay in `global.scss`.
 * Returns a cleanup function that restores the previous value.
 */
export function syncThemeColor(token: string): () => void {
  const theme = document.querySelector('meta[name="theme-color"]');
  if (!theme) return () => {};

  const previous = theme.getAttribute('content');
  const color = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  if (color) theme.setAttribute('content', color);

  return () => {
    if (previous !== null) theme.setAttribute('content', previous);
  };
}
