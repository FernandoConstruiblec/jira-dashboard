import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Category, DashboardConfig, Holiday } from '../contract/snapshot';

const CATEGORIES: Category[] = [
  'POR_HACER',
  'EN_CURSO',
  'EN_REVISION',
  'VALIDACION_TECNICA',
  'COMPLETADA',
];

export class ConfigError extends Error {}

/** Valida la configuración y devuelve una copia con valores por defecto. */
export function validateConfig(raw: unknown): DashboardConfig {
  const errors: string[] = [];
  const c = (raw ?? {}) as Partial<DashboardConfig>;

  if (!Array.isArray(c.projects) || c.projects.length === 0) {
    errors.push('"projects" debe ser una lista con al menos un proyecto.');
  } else {
    c.projects.forEach((p, i) => {
      if (!p?.key) errors.push(`projects[${i}].key es obligatorio.`);
      if (!p?.label) errors.push(`projects[${i}].label es obligatorio.`);
      if (!Number.isInteger(p?.boardId))
        errors.push(`projects[${i}].boardId debe ser un número entero.`);
      const labels: unknown = p?.excludeRestrictionLabels;
      if (labels !== undefined && (!Array.isArray(labels) || labels.some((l) => typeof l !== 'string' || l.trim() === '')))
        errors.push(`projects[${i}].excludeRestrictionLabels debe ser una lista de etiquetas no vacías.`);
    });
  }

  const statusMap = c.statusMap ?? {};
  for (const [id, cat] of Object.entries(statusMap)) {
    if (!CATEGORIES.includes(cat)) {
      errors.push(
        `statusMap["${id}"] = "${cat}" no es una categoría válida (${CATEGORIES.join(', ')}).`,
      );
    }
  }

  const hide = c.hideEmptyCategories ?? [];
  hide.forEach((cat) => {
    if (!CATEGORIES.includes(cat))
      errors.push(`hideEmptyCategories contiene "${cat}", que no es una categoría válida.`);
  });

  if (!c.fields?.sprint || !c.fields?.startDate) {
    errors.push('"fields.sprint" y "fields.startDate" son obligatorios.');
  }

  const mode = c.duration?.mode ?? 'businessDays';
  if (mode !== 'businessDays' && mode !== 'calendarDays') {
    errors.push('"duration.mode" debe ser "businessDays" o "calendarDays".');
  }
  // Cada feriado puede ser "AAAA-MM-DD" o { "date": "AAAA-MM-DD", "name": "…" }.
  const rawHolidays = (c.duration?.holidays ?? []) as unknown[];
  const holidays: Holiday[] = [];
  rawHolidays.forEach((h, i) => {
    const date = typeof h === 'string' ? h : (h as Partial<Holiday>)?.date;
    const name = typeof h === 'string' ? '' : String((h as Partial<Holiday>)?.name ?? '');
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) {
      errors.push(`duration.holidays[${i}] tiene la fecha "${String(date)}"; usa el formato AAAA-MM-DD.`);
    } else {
      holidays.push({ date, name });
    }
  });

  (c.people ?? []).forEach((p, i) => {
    if (!p?.accountId) errors.push(`people[${i}].accountId es obligatorio.`);
    if (p?.includeInMetrics !== undefined && typeof p.includeInMetrics !== 'boolean')
      errors.push(`people[${i}].includeInMetrics debe ser true o false.`);
  });

  const includeUnassigned = c.includeUnassigned ?? true;
  if (typeof includeUnassigned !== 'boolean') {
    errors.push('"includeUnassigned" debe ser true o false.');
  }

  const restrictionIssueTypes = c.restrictionIssueTypes ?? ['Restricciones', 'Restricción'];
  if (
    !Array.isArray(restrictionIssueTypes) ||
    restrictionIssueTypes.some((t) => typeof t !== 'string' || t.trim() === '')
  ) {
    errors.push('"restrictionIssueTypes" debe ser una lista de nombres de tipo de incidencia no vacíos.');
  }

  const restrictionOwnerLabels = c.restrictionOwnerLabels ?? {};
  if (
    typeof restrictionOwnerLabels !== 'object' ||
    restrictionOwnerLabels === null ||
    Array.isArray(restrictionOwnerLabels) ||
    Object.values(restrictionOwnerLabels).some((v) => typeof v !== 'string' || v.trim() === '')
  ) {
    errors.push('"restrictionOwnerLabels" debe ser un objeto { "etiqueta": "Nombre de la persona" }.');
  }

  if (errors.length) {
    throw new ConfigError(`Configuración inválida:\n- ${errors.join('\n- ')}`);
  }

  return {
    projects: c.projects!,
    statusMap,
    hideEmptyCategories: hide,
    fields: {
      ...c.fields!,
      ...(Array.isArray(c.fields!.nonComplianceReason)
        ? { nonComplianceReason: [...c.fields!.nonComplianceReason] }
        : {}),
    },
    ...(typeof c.nonComplianceReasonFieldName === 'string' && c.nonComplianceReasonFieldName.trim()
      ? { nonComplianceReasonFieldName: c.nonComplianceReasonFieldName.trim() }
      : {}),
    duration: { mode, holidays },
    people: c.people ?? [],
    includeUnassigned,
    restrictionIssueTypes,
    restrictionOwnerLabels,
  };
}

export function loadConfig(path?: string): DashboardConfig {
  // Por defecto, backend/dashboard.config.json (igual desde src/ o dist/), sin importar
  // desde qué carpeta se arranque el proceso.
  const file = resolve(path || process.env.DASHBOARD_CONFIG_PATH || join(__dirname, '../../dashboard.config.json'));
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    throw new ConfigError(`No se encontró la configuración en ${file}.`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    throw new ConfigError(`${file} no es JSON válido: ${(e as Error).message}`);
  }
  return validateConfig(parsed);
}
