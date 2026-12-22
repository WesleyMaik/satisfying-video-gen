/** Human label for a render"s estimated time left, rounded so it does not flicker every update. */
export const formatRemaining = (remainingMs: number | null): string => {
  if (remainingMs === null) return "Estimating time left…";
  const seconds = Math.ceil(remainingMs / 1000);
  if (seconds <= 5) return "Almost done";
  if (seconds < 60) return `About ${Math.ceil(seconds / 5) * 5}s left`;
  const rounded = Math.ceil(seconds / 10) * 10;
  const minutes = Math.floor(rounded / 60);
  const rest = rounded % 60;
  return rest === 0 ? `About ${minutes}m left` : `About ${minutes}m ${rest}s left`;
};
