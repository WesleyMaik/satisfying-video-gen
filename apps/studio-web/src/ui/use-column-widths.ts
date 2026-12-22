import * as React from 'react';

export type SideColumn = 'sidebar' | 'inspector';
export type ColumnWidths = Record<SideColumn, number>;

/** Pixels. The middle column keeps its own minimum in the grid template. */
export const COLUMN_LIMITS: Record<SideColumn, { min: number; max: number; initial: number }> = {
  sidebar: { min: 200, max: 480, initial: 288 },
  inspector: { min: 280, max: 720, initial: 352 },
};

const STORAGE_KEY = 'sve-column-widths';

export const clampWidth = (column: SideColumn, width: unknown): number => {
  const { min, max, initial } = COLUMN_LIMITS[column];
  return typeof width === 'number' && Number.isFinite(width) ? Math.round(Math.min(max, Math.max(min, width))) : initial;
};

function read(): ColumnWidths {
  let stored: Partial<Record<SideColumn, unknown>> = {};
  try {
    stored = (JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') ?? {}) as typeof stored;
  } catch {
    // Unreadable widths are only a lost preference.
  }
  return { sidebar: clampWidth('sidebar', stored.sidebar), inspector: clampWidth('inspector', stored.inspector) };
}

/** Widths of the side columns, remembered between visits. */
export function useColumnWidths(): [ColumnWidths, (column: SideColumn, width: number) => void] {
  const [widths, setWidths] = React.useState(read);
  React.useEffect(() => localStorage.setItem(STORAGE_KEY, JSON.stringify(widths)), [widths]);
  const setWidth = React.useCallback(
    (column: SideColumn, width: number) => setWidths((current) => ({ ...current, [column]: clampWidth(column, width) })),
    [],
  );
  return [widths, setWidth];
}
