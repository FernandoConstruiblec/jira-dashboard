import { emptyCounts, type CategoryCounts } from './categories';
import { NONE, type Filters } from './filters';
import type { Model, Restriction } from './model';

const DAY_MS = 86_400_000;

export const isOpen = (r: Restriction) => r.category !== 'COMPLETADA';

/**
 * Restricciones que pasan los filtros de proyecto, épico y estado. El filtro de
 * persona no aplica: las restricciones son externas al equipo.
 */
export function filterRestrictions(model: Model, f: Filters): Restriction[] {
  return model.restrictions.filter((r) => {
    if (f.project && r.projectKey !== f.project) return false;
    if (f.epic === NONE && r.epicKeys.length > 0) return false;
    if (f.epic && f.epic !== NONE && !r.epicKeys.includes(f.epic)) return false;
    if (f.category && r.category !== f.category) return false;
    return true;
  });
}

/** Abiertas primero; dentro de cada grupo, de la más antigua a la más reciente. */
export function sortRestrictions(list: Restriction[]): Restriction[] {
  return [...list].sort(
    (a, b) =>
      Number(isOpen(b)) - Number(isOpen(a)) ||
      a.created - b.created ||
      a.key.localeCompare(b.key, undefined, { numeric: true }),
  );
}

/**
 * Días calendario abierta: si sigue abierta, desde su creación hasta `now`; si se
 * resolvió, hasta el último cambio de categoría de estado. null si no hay fecha.
 */
export function daysOpen(r: Restriction, now: number): number | null {
  const end = isOpen(r) ? now : r.statusCategoryChanged;
  if (end === null || Number.isNaN(r.created)) return null;
  return Math.max(0, Math.floor((end - r.created) / DAY_MS));
}

export interface RestrictionSummary {
  total: number;
  open: number;
  resolved: number;
  counts: CategoryCounts;
}

export function summarizeRestrictions(list: Restriction[]): RestrictionSummary {
  const counts = emptyCounts();
  for (const r of list) counts[r.category]++;
  const resolved = counts.COMPLETADA;
  return { total: list.length, open: list.length - resolved, resolved, counts };
}
