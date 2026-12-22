import * as React from 'react';

/**
 * `true` once the element has entered the viewport (or its scroll container) and stays `true`,
 * so expensive content such as thumbnails renders only when first seen.
 */
export function useInView<T extends Element>(
  rootMargin = '200px',
): [React.RefCallback<T>, boolean] {
  const [seen, setSeen] = React.useState(false);
  const observer = React.useRef<IntersectionObserver | null>(null);
  const ref = React.useCallback<React.RefCallback<T>>(
    (node) => {
      observer.current?.disconnect();
      if (!node || seen) return;
      if (typeof IntersectionObserver === 'undefined') {
        setSeen(true);
        return;
      }
      observer.current = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            setSeen(true);
            observer.current?.disconnect();
          }
        },
        { rootMargin },
      );
      observer.current.observe(node);
    },
    [rootMargin, seen],
  );
  React.useEffect(() => () => observer.current?.disconnect(), []);
  return [ref, seen];
}
