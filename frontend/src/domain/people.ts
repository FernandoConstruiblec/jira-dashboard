import type { CategoryCounts } from './categories';
import { filterUnits, UNASSIGNED, type Filters } from './filters';
import { completedPct, countByCategory } from './metrics';
import type { Model, PersonInfo, Unit } from './model';
import { combineSprintMetrics, restrictSprintMetrics, type CombinedSprintMetrics, type SprintMetrics } from './sprints';

export interface PersonRow {
  id: string;
  name: string;
  role: string | null;
  focus: boolean;
  unassigned: boolean;
  total: number;
  counts: CategoryCounts;
  completedPct: number | null;
  /** Carga por proyecto: total y completadas. */
  byProject: Record<string, { total: number; completed: number }>;
}

/**
 * Carga y avance por responsable actual (campo Assignee de cada UE: la subtarea,
 * no su historia). El filtro de persona no se aplica aquí: la vista compara personas.
 *
 * Con `teamOnly`, solo aparecen las personas configuradas y la categoría Sin asignar.
 */
const assigneeId = (u: Unit) => u.assignee?.accountId ?? UNASSIGNED;

interface PersonHeader {
  id: string;
  name: string;
  role: string | null;
  focus: boolean;
  unassigned: boolean;
}

/**
 * Personas a mostrar. Con personas marcadas con includeInMetrics, solo ellas (y Sin
 * asignar si cuenta), y `teamOnly` no aplica. Si no, equipo configurado + Sin asignar,
 * y con `teamOnly` false también las de `units`.
 */
function personHeaders(model: Model, units: Unit[], teamOnly: boolean): PersonHeader[] {
  const info = new Map<string, PersonInfo>(model.people.map((p) => [p.accountId, p]));
  const names = new Map<string, string>();
  for (const u of units) if (u.assignee) names.set(u.assignee.accountId, u.assignee.displayName);
  const ids = new Set<string>();
  if (model.metricsFilterActive) {
    model.metricsPeople.forEach((p) => ids.add(p.accountId));
    if (model.countsUnassigned) ids.add(UNASSIGNED);
  } else {
    model.config.people.forEach((p) => ids.add(p.accountId));
    if (!teamOnly) for (const u of units) ids.add(assigneeId(u));
    ids.add(UNASSIGNED);
  }
  return [...ids].map((id) => {
    const person = info.get(id);
    return {
      id,
      name: id === UNASSIGNED ? 'Sin asignar' : person?.name ?? names.get(id) ?? id,
      role: person?.role ?? null,
      focus: person?.focus ?? false,
      unassigned: id === UNASSIGNED,
    };
  });
}

/** Orden: foco, resto del equipo configurado, otras personas, Sin asignar; luego por carga. */
function sortPeople<T extends PersonHeader>(model: Model, rows: T[], size: (r: T) => number): T[] {
  const configuredOrder = new Map(model.config.people.map((p, i) => [p.accountId, i]));
  const rank = (r: T) => (r.unassigned ? 3 : r.focus ? 0 : configuredOrder.has(r.id) ? 1 : 2);
  return rows.sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (configuredOrder.get(a.id) ?? 0) - (configuredOrder.get(b.id) ?? 0) ||
      size(b) - size(a) ||
      a.name.localeCompare(b.name),
  );
}

/**
 * Carga y avance por responsable actual (campo Assignee de cada UE: la subtarea,
 * no su historia). El filtro de persona no se aplica aquí: la vista compara personas.
 *
 * Con `teamOnly`, solo aparecen las personas configuradas y la categoría Sin asignar.
 * Si hay personas con includeInMetrics, solo aparecen ellas (y Sin asignar si cuenta).
 */
export function peopleRows(model: Model, f: Filters, teamOnly: boolean): PersonRow[] {
  const units = filterUnits(model, f, ['person']);
  const groups = new Map<string, Unit[]>();
  for (const u of units) {
    const list = groups.get(assigneeId(u)) ?? [];
    list.push(u);
    groups.set(assigneeId(u), list);
  }

  const rows: PersonRow[] = personHeaders(model, units, teamOnly).map((h) => {
    const list = groups.get(h.id) ?? [];
    const byProject: PersonRow['byProject'] = {};
    for (const p of model.projects) byProject[p.key] = { total: 0, completed: 0 };
    for (const u of list) {
      byProject[u.projectKey].total++;
      if (u.category === 'COMPLETADA') byProject[u.projectKey].completed++;
    }
    return {
      ...h,
      total: list.length,
      counts: countByCategory(list),
      completedPct: completedPct(list),
      byProject,
    };
  });

  return sortPeople(model, rows, (r) => r.total);
}

export interface PersonSprintRow extends PersonHeader {
  /** Métricas combinadas de la persona en los sprints elegidos (uno por proyecto). */
  combined: CombinedSprintMetrics;
}

/**
 * Estadísticas por persona sobre varios sprints sumados (normalmente uno de cada proyecto).
 * Usa el responsable actual de cada UE, como el resto de la vista de personas.
 */
export function peopleSprintRows(model: Model, parts: SprintMetrics[], teamOnly: boolean): PersonSprintRow[] {
  const units = parts.flatMap((m) => [...m.scope.map((s) => s.unit), ...m.removed.map((r) => r.unit)]);
  const rows = personHeaders(model, units, teamOnly).map((h) => ({
    ...h,
    combined: combineSprintMetrics(parts.map((m) => restrictSprintMetrics(m, (u) => assigneeId(u) === h.id))),
  }));
  return sortPeople(model, rows, (r) => r.combined.total);
}
