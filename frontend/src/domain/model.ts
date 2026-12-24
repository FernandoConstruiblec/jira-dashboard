import { categorize, type UnitCategory } from './categories';
import type {
  ChangeEvent,
  DashboardConfig,
  IssueLinkRef,
  PersonConfig,
  Snapshot,
  SnapshotIssue,
  SnapshotSprint,
  SnapshotStatus,
} from './contract';
import { durationDays } from './dates';

/**
 * Unidad de ejecución (UE): la pieza que se cuenta.
 * - Una historia/tarea/error con subtareas aporta sus subtareas (el padre no cuenta).
 * - Una historia/tarea/error sin subtareas es su propia UE.
 * - Los épicos nunca son UE.
 * - Las restricciones (por tipo o por título, ver `Restriction`) nunca son UE ni cuentan como subtareas.
 * - Con personas en includeInMetrics, solo las UE de esas personas (y sin asignar, con
 *   includeUnassigned) entran al modelo.
 */
export interface Unit {
  key: string;
  summary: string;
  projectKey: string;
  typeName: string;
  isSubtask: boolean;
  /** Para subtareas: la historia/tarea padre. */
  parentKey: string | null;
  epicKey: string | null;
  statusId: string;
  statusName: string;
  category: UnitCategory;
  assignee: { accountId: string; displayName: string } | null;
  sprintIds: number[];
  /** Incidencia cuyo campo Sprint define la pertenencia (las subtareas heredan del padre). */
  membershipKey: string;
  created: number;
  statusCategoryChanged: number | null;
  /** Razón de no cumplimiento de Jira; las subtareas sin razón propia usan la del padre. */
  nonComplianceReason: string | null;
}

export type DurationIssue = 'sin-fechas' | 'solo-inicio' | 'solo-fin' | 'fechas-invertidas' | null;

export interface Epic {
  key: string;
  projectKey: string;
  summary: string;
  statusName: string;
  category: UnitCategory;
  startDate: string | null;
  dueDate: string | null;
  /** Peso del épico en días; null si no puede calcularse. */
  duration: number | null;
  durationIssue: DurationIssue;
  unitKeys: string[];
}

export interface SprintInfo extends SnapshotSprint {
  projectLabel: string;
}

export interface ProjectInfo {
  key: string;
  label: string;
  name: string;
}

export interface PersonInfo {
  accountId: string;
  name: string;
  role: string | null;
  focus: boolean;
  configured: boolean;
}

/** Incidencia a la que afecta una restricción (su padre o la que "bloquea"). */
export interface RestrictedItem {
  key: string;
  /** null si la incidencia no está en los datos descargados (p. ej. otro proyecto). */
  summary: string | null;
  typeName: string | null;
  statusName: string | null;
  category: UnitCategory | null;
  epicKey: string | null;
  assignee: { accountId: string; displayName: string } | null;
  /** Cómo se relaciona: la restricción es su subtarea o la vincula con "bloquea". */
  via: 'padre' | 'vinculo';
  /** Sprints de la actividad restringida (las subtareas, los de su padre). */
  sprintIds: number[];
}

/**
 * Restricción: impedimento registrado en Jira con un tipo de
 * `restrictionIssueTypes` o con un título que empieza por «Restricción»
 * (no es una UE ni cuenta en el avance de nadie), o
 * una actividad del equipo (p. ej. una HU) que bloquea a otras con el vínculo
 * "bloquea" (sigue contando como UE en su propio avance).
 */
export interface Restriction {
  key: string;
  /** 'tipo': restricción por tipo de incidencia o por título. 'bloqueo': actividad que bloquea a otras. */
  kind: 'tipo' | 'bloqueo';
  typeName: string;
  summary: string;
  projectKey: string;
  statusId: string;
  statusName: string;
  category: UnitCategory;
  assignee: { accountId: string; displayName: string } | null;
  /** Etiquetas de Jira: quién debe levantar la restricción. */
  labels: string[];
  created: number;
  statusCategoryChanged: number | null;
  /** YYYY-MM-DD */
  dueDate: string | null;
  restricts: RestrictedItem[];
  /** Épico de lo restringido (el primero, si hay varios). */
  epicKey: string | null;
  /** Todos los épicos de lo restringido, sin repetir. */
  epicKeys: string[];
  /** Sprints de la propia restricción (heredados del padre, como las subtareas). */
  ownSprintIds: number[];
  /**
   * Sprints a los que afecta: los propios más los de lo que restringe. Una
   * restricción pertenece a un sprint si ella o algo que bloquea está en él.
   */
  sprintIds: number[];
}

export interface UnmappedStatus {
  projectKey: string;
  statusId: string;
  statusName: string;
  units: number;
}

export interface Model {
  generatedAt: number;
  source: Snapshot['source'];
  jiraBaseUrl: string | null;
  config: DashboardConfig;
  projects: ProjectInfo[];
  units: Unit[];
  unitByKey: Map<string, Unit>;
  epics: Epic[];
  epicByKey: Map<string, Epic>;
  sprints: SprintInfo[];
  sprintById: Map<number, SprintInfo>;
  issueByKey: Map<string, SnapshotIssue>;
  /** Estados definidos en el flujo de cada proyecto (para revisar el mapeo). */
  statusesFromJira: SnapshotStatus[];
  /** Eventos por incidencia, en orden cronológico, con fecha numérica. null = sin historial. */
  history: Map<string, TimedEvent[]> | null;
  historyInfo: Snapshot['history'];
  people: PersonInfo[];
  /**
   * true si alguna persona tiene includeInMetrics: solo sus UE (y las sin asignar,
   * con includeUnassigned) entran al dashboard.
   */
  metricsFilterActive: boolean;
  /** Si las UE sin responsable entran a los cálculos. */
  countsUnassigned: boolean;
  /** Personas cuyas UE se cuentan (con el filtro inactivo, todas las de `people`). */
  metricsPeople: PersonInfo[];
  restrictions: Restriction[];
  excluded: {
    issues: number;
    epics: number;
    sprints: number;
    /** UE que quedan fuera por ser de otras personas (o sin asignar, sin includeUnassigned). */
    otherAssignees: number;
  };
  unmappedStatuses: UnmappedStatus[];
  warnings: string[];
}

export interface TimedEvent extends ChangeEvent {
  time: number;
}

function sprintExcluded(sprint: SnapshotSprint, config: DashboardConfig): boolean {
  const pattern = config.projects.find((p) => p.key === sprint.projectKey)?.excludeSprintPattern;
  return Boolean(pattern) && sprint.name.toLowerCase().includes(pattern!.toLowerCase());
}

function durationIssue(start: string | null, end: string | null, duration: number | null): DurationIssue {
  if (duration !== null) return null;
  if (!start && !end) return 'sin-fechas';
  if (!end) return 'solo-inicio';
  if (!start) return 'solo-fin';
  return 'fechas-invertidas';
}

const ts = (iso: string | null): number | null => (iso ? Date.parse(iso) : null);

/** Minúsculas, sin tildes ni espacios sobrantes: "Restricción" = "restriccion". */
export function normalizeName(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

/**
 * Título que empieza por «Restricción» (p. ej. "🔒 Restricción · …"), para proyectos sin
 * ese tipo de incidencia. El plural no vale: en SGCC son tareas que agrupan restricciones.
 */
const isRestrictionTitle = (summary: string) => /^[^a-z0-9]*restriccion\b/.test(normalizeName(summary));

/** Vínculo saliente de tipo "Blocks" ("esta incidencia bloquea a…"). */
function isBlocksOutward(link: IssueLinkRef): boolean {
  if (link.direction !== 'outward') return false;
  const type = normalizeName(link.type);
  const label = normalizeName(link.label);
  return type === 'blocks' || type === 'bloquea' || label === 'blocks' || label === 'bloquea';
}

export function buildModel(snapshot: Snapshot): Model {
  const config = snapshot.config;
  const issueByKey = new Map(snapshot.issues.map((i) => [i.key, i]));
  const projectLabel = new Map(snapshot.projects.map((p) => [p.key, p.label]));

  // --- Sprints -------------------------------------------------------------
  const excludedSprintIds = new Set<number>();
  const sprints: SprintInfo[] = [];
  for (const s of snapshot.sprints) {
    if (!projectLabel.has(s.projectKey) || sprintExcluded(s, config)) {
      excludedSprintIds.add(s.id);
      continue;
    }
    sprints.push({ ...s, projectLabel: projectLabel.get(s.projectKey)! });
  }

  // --- Restricciones (tipos configurados o título) -----------------------------------
  const restrictionTypes = new Set((config.restrictionIssueTypes ?? []).map(normalizeName));
  const isRestriction = (i: SnapshotIssue) =>
    i.level !== 'epic' && (restrictionTypes.has(normalizeName(i.typeName)) || isRestrictionTitle(i.summary));

  // --- Etiquetas descartadas (p. ej. «no-se-hara») ---------------------------
  const discardedLabels = new Map(
    config.projects.map((p) => [p.key, new Set((p.excludeLabels ?? []).map((l) => l.toLowerCase()))]),
  );
  const hasDiscardedLabel = (i: SnapshotIssue) =>
    (i.labels ?? []).some((l) => discardedLabels.get(i.projectKey)?.has(l.toLowerCase()));
  /** Por su propia etiqueta o, si es subtarea, por la de su padre. Los épicos van en `excludedEpics`. */
  const isDiscarded = (i: SnapshotIssue): boolean => {
    if (hasDiscardedLabel(i)) return true;
    const parent = i.level === 'subtask' && i.parentKey ? issueByKey.get(i.parentKey) : undefined;
    return parent !== undefined && hasDiscardedLabel(parent);
  };

  // --- Jerarquía ------------------------------------------------------------
  // Las restricciones no cuentan como subtareas: una historia cuyas únicas hijas
  // son restricciones es su propia UE. Lo mismo con las subtareas descartadas.
  let excludedIssues = 0;
  const childrenOf = new Map<string, SnapshotIssue[]>();
  for (const i of snapshot.issues) {
    if (i.level === 'subtask' && i.parentKey && !isRestriction(i)) {
      if (isDiscarded(i)) {
        excludedIssues++;
        continue;
      }
      const list = childrenOf.get(i.parentKey) ?? [];
      list.push(i);
      childrenOf.set(i.parentKey, list);
    }
  }

  const epicOf = (issue: SnapshotIssue): string | null => {
    if (issue.level === 'standard') {
      const parent = issue.parentKey ? issueByKey.get(issue.parentKey) : undefined;
      return parent?.level === 'epic' ? parent.key : null;
    }
    if (issue.level === 'subtask') {
      const parent = issue.parentKey ? issueByKey.get(issue.parentKey) : undefined;
      return parent ? epicOf(parent) : null;
    }
    return null;
  };

  const excludedEpics = new Set([
    ...config.projects.flatMap((p) => p.excludeEpics ?? []),
    ...snapshot.issues.filter((i) => i.level === 'epic' && hasDiscardedLabel(i)).map((i) => i.key),
  ]);

  // Una incidencia sin épico queda fuera si todos sus sprints están excluidos
  // (p. ej. tareas sueltas de sprints IoT).
  const onlyExcludedSprints = (ids: number[]) =>
    ids.length > 0 && ids.every((id) => excludedSprintIds.has(id));

  const isExcluded = (issue: SnapshotIssue, epicKey: string | null): boolean => {
    if (epicKey && excludedEpics.has(epicKey)) return true;
    if (!epicKey) {
      const membership =
        issue.level === 'subtask' && issue.parentKey ? issueByKey.get(issue.parentKey) ?? issue : issue;
      if (onlyExcludedSprints(membership.sprintIds)) return true;
    }
    return false;
  };

  // --- Personas incluidas en las métricas ------------------------------------
  const metricsIds = new Set(config.people.filter((p) => p.includeInMetrics).map((p) => p.accountId));
  const metricsFilterActive = metricsIds.size > 0;
  const countsUnassigned = !metricsFilterActive || (config.includeUnassigned ?? true);
  const counts = (u: Unit) =>
    !metricsFilterActive || (u.assignee ? metricsIds.has(u.assignee.accountId) : countsUnassigned);

  // --- Unidades de ejecución ----------------------------------------------
  const units: Unit[] = [];
  let otherAssignees = 0;
  const addUnit = (u: Unit) => {
    if (counts(u)) units.push(u);
    else otherAssignees++;
  };

  const toUnit = (issue: SnapshotIssue, epicKey: string | null, membership: SnapshotIssue): Unit => ({
    key: issue.key,
    summary: issue.summary,
    projectKey: issue.projectKey,
    typeName: issue.typeName,
    isSubtask: issue.level === 'subtask',
    parentKey: issue.level === 'subtask' ? issue.parentKey : null,
    epicKey,
    statusId: issue.statusId,
    statusName: issue.statusName,
    category: categorize(issue.statusId, config),
    assignee: issue.assignee,
    // Las subtareas heredan el sprint del padre; se usa el del padre por consistencia.
    sprintIds: membership.sprintIds.filter((id) => !excludedSprintIds.has(id)),
    membershipKey: membership.key,
    created: Date.parse(issue.created),
    statusCategoryChanged: ts(issue.statusCategoryChanged),
    nonComplianceReason: issue.nonComplianceReason ?? (membership !== issue ? membership.nonComplianceReason ?? null : null),
  });

  for (const issue of snapshot.issues) {
    if (issue.level !== 'standard' || isRestriction(issue)) continue;
    const epicKey = epicOf(issue);
    const subtasks = childrenOf.get(issue.key) ?? [];
    if (isDiscarded(issue) || isExcluded(issue, epicKey)) {
      excludedIssues += 1 + subtasks.length;
      continue;
    }
    if (subtasks.length === 0) addUnit(toUnit(issue, epicKey, issue));
    else for (const st of subtasks) addUnit(toUnit(st, epicKey, issue));
  }

  // Subtareas cuyo padre no se descargó (no debería ocurrir): se cuentan solas.
  for (const issue of snapshot.issues) {
    if (issue.level !== 'subtask' || isRestriction(issue)) continue;
    if (issue.parentKey && (issueByKey.has(issue.parentKey) || isDiscarded(issue))) continue;
    if (isExcluded(issue, null)) {
      excludedIssues++;
      continue;
    }
    addUnit(toUnit(issue, null, issue));
  }

  // --- Restricciones --------------------------------------------------------
  // No pasan por el filtro de personas: son externas y se muestran todas.
  const restrictions: Restriction[] = [];
  const restrictedItem = (key: string, via: RestrictedItem['via']): RestrictedItem => {
    const target = issueByKey.get(key);
    if (!target) {
      return { key, summary: null, typeName: null, statusName: null, category: null, epicKey: null, assignee: null, via, sprintIds: [] };
    }
    const targetMembership = target.level === 'subtask' && target.parentKey ? issueByKey.get(target.parentKey) ?? target : target;
    return {
      key,
      summary: target.summary,
      typeName: target.typeName,
      statusName: target.statusName,
      category: categorize(target.statusId, config),
      epicKey: target.level === 'epic' ? target.key : epicOf(target),
      assignee: target.assignee,
      via,
      sprintIds: targetMembership.sprintIds.filter((id) => !excludedSprintIds.has(id)),
    };
  };
  for (const issue of snapshot.issues) {
    if (issue.level === 'epic') continue;
    const byType = isRestriction(issue);
    if (!byType && !(issue.links ?? []).some(isBlocksOutward)) continue;
    if (isDiscarded(issue)) {
      if (byType) excludedIssues++;
      continue;
    }
    // Una actividad que bloquea no restringe a su padre: solo a lo que vincula.
    const parent = byType && issue.level === 'subtask' && issue.parentKey ? issueByKey.get(issue.parentKey) : undefined;
    const restricts: RestrictedItem[] = [];
    if (parent) restricts.push(restrictedItem(parent.key, 'padre'));
    for (const link of issue.links ?? []) {
      if (!isBlocksOutward(link) || restricts.some((r) => r.key === link.key)) continue;
      restricts.push(restrictedItem(link.key, 'vinculo'));
    }
    const epicKeys = [...new Set(restricts.map((r) => r.epicKey).filter((k): k is string => k !== null))];
    if (!byType && restricts.length === 0) continue;
    const epicKey = parent || !byType ? epicOf(issue) : epicKeys[0] ?? null;
    if (isExcluded(issue, epicKey) || (byType && !parent && epicKeys.length > 0 && epicKeys.every((k) => excludedEpics.has(k)))) {
      if (byType) excludedIssues++; // las de 'bloqueo' ya se contaron como actividades
      continue;
    }
    const membership = issue.level === 'subtask' && issue.parentKey ? issueByKey.get(issue.parentKey) ?? issue : issue;
    const ownSprintIds = membership.sprintIds.filter((id) => !excludedSprintIds.has(id));
    restrictions.push({
      key: issue.key,
      kind: byType ? 'tipo' : 'bloqueo',
      typeName: issue.typeName,
      summary: issue.summary,
      projectKey: issue.projectKey,
      statusId: issue.statusId,
      statusName: issue.statusName,
      category: categorize(issue.statusId, config),
      assignee: issue.assignee,
      created: Date.parse(issue.created),
      statusCategoryChanged: ts(issue.statusCategoryChanged),
      // La etiqueta «restriccion» solo marca la incidencia; no dice quién la levanta.
      labels: (issue.labels ?? []).filter((l) => normalizeName(l) !== 'restriccion'),
      dueDate: issue.dueDate,
      restricts,
      epicKey,
      epicKeys: epicKey && !epicKeys.includes(epicKey) ? [epicKey, ...epicKeys] : epicKeys,
      ownSprintIds,
      sprintIds: [...new Set([...ownSprintIds, ...restricts.flatMap((t) => t.sprintIds)])],
    });
  }
  restrictions.sort((a, b) => a.key.localeCompare(b.key, undefined, { numeric: true }));

  units.sort((a, b) => a.key.localeCompare(b.key, undefined, { numeric: true }));
  const unitByKey = new Map(units.map((u) => [u.key, u]));

  // --- Épicos -------------------------------------------------------------
  const epics: Epic[] = [];
  const holidayDates = config.duration.holidays.map((h) => h.date);
  for (const issue of snapshot.issues) {
    if (issue.level !== 'epic' || excludedEpics.has(issue.key)) continue;
    const duration = durationDays(issue.startDate, issue.dueDate, config.duration.mode, holidayDates);
    epics.push({
      key: issue.key,
      projectKey: issue.projectKey,
      summary: issue.summary,
      statusName: issue.statusName,
      category: categorize(issue.statusId, config),
      startDate: issue.startDate,
      dueDate: issue.dueDate,
      duration,
      durationIssue: durationIssue(issue.startDate, issue.dueDate, duration),
      unitKeys: [],
    });
  }
  epics.sort((a, b) => a.key.localeCompare(b.key, undefined, { numeric: true }));
  const epicByKey = new Map(epics.map((e) => [e.key, e]));
  for (const u of units) if (u.epicKey) epicByKey.get(u.epicKey)?.unitKeys.push(u.key);

  // --- Historial ----------------------------------------------------------
  let history: Map<string, TimedEvent[]> | null = null;
  if (snapshot.changelogs) {
    history = new Map();
    for (const [key, events] of Object.entries(snapshot.changelogs)) {
      history.set(
        key,
        events.map((e) => ({ ...e, time: Date.parse(e.at) })).sort((a, b) => a.time - b.time),
      );
    }
  }

  // --- Personas -----------------------------------------------------------
  const configured = new Map<string, PersonConfig>(config.people.map((p) => [p.accountId, p]));
  const people = new Map<string, PersonInfo>();
  config.people.forEach((p) =>
    people.set(p.accountId, {
      accountId: p.accountId,
      name: p.name,
      role: p.role ?? null,
      focus: Boolean(p.focus),
      configured: true,
    }),
  );
  for (const u of units) {
    if (u.assignee && !people.has(u.assignee.accountId)) {
      people.set(u.assignee.accountId, {
        accountId: u.assignee.accountId,
        name: u.assignee.displayName,
        role: null,
        focus: false,
        configured: configured.has(u.assignee.accountId),
      });
    }
  }

  // --- Calidad de datos ---------------------------------------------------
  const unmapped = new Map<string, UnmappedStatus>();
  for (const u of units) {
    if (u.category !== 'SIN_MAPEAR') continue;
    const k = `${u.projectKey}:${u.statusId}`;
    const entry = unmapped.get(k) ?? { projectKey: u.projectKey, statusId: u.statusId, statusName: u.statusName, units: 0 };
    entry.units++;
    unmapped.set(k, entry);
  }

  return {
    generatedAt: Date.parse(snapshot.generatedAt),
    source: snapshot.source,
    jiraBaseUrl: snapshot.jiraBaseUrl,
    config,
    projects: snapshot.projects,
    units,
    unitByKey,
    epics,
    epicByKey,
    sprints,
    sprintById: new Map(sprints.map((s) => [s.id, s])),
    issueByKey,
    statusesFromJira: snapshot.statuses,
    history,
    historyInfo: snapshot.history,
    people: [...people.values()],
    metricsFilterActive,
    countsUnassigned,
    metricsPeople: [...people.values()].filter((p) => !metricsFilterActive || metricsIds.has(p.accountId)),
    restrictions,
    excluded: {
      issues: excludedIssues,
      epics: snapshot.issues.filter((i) => i.level === 'epic' && excludedEpics.has(i.key)).length,
      sprints: excludedSprintIds.size,
      otherAssignees,
    },
    unmappedStatuses: [...unmapped.values()],
    warnings: snapshot.warnings,
  };
}
