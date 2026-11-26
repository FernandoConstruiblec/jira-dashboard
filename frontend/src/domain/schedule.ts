import { durationDays } from './dates';
import { epicMatches, type Filters } from './filters';
import type { Model } from './model';

/** Fecha de hoy (AAAA-MM-DD) en la zona horaria del equipo. */
export function todayInEcuador(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guayaquil' }).format(now);
}

function previousDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export interface ExpectedProgress {
  /** % de la duración planificada que ya debería haber transcurrido. null si no hay épicos con duración. */
  pct: number | null;
  elapsedDays: number;
  totalDays: number;
  epicsCounted: number;
}

/**
 * Avance esperado según el calendario de los épicos: Σ días transcurridos de cada épico
 * (hasta ayer, sin pasar su vencimiento) / Σ duración de los épicos × 100.
 *
 * Usa los mismos épicos y la misma forma de contar días que el avance ponderado, para
 * que ambos porcentajes sean comparables. Los filtros de persona y estado no aplican:
 * el calendario es del épico completo.
 */
export function expectedProgress(model: Model, f: Filters, today = todayInEcuador()): ExpectedProgress {
  const { mode, holidays } = model.config.duration;
  const holidayDates = holidays.map((h) => h.date);
  const yesterday = previousDay(today);
  let elapsedDays = 0;
  let totalDays = 0;
  let epicsCounted = 0;

  for (const epic of model.epics) {
    if (!epicMatches(epic, f) || epic.duration === null) continue;
    epicsCounted++;
    totalDays += epic.duration;
    if (epic.startDate! > yesterday) continue;
    const end = epic.dueDate! < yesterday ? epic.dueDate! : yesterday;
    elapsedDays += durationDays(epic.startDate, end, mode, holidayDates) ?? 0;
  }

  return {
    pct: totalDays > 0 ? (elapsedDays / totalDays) * 100 : null,
    elapsedDays,
    totalDays,
    epicsCounted,
  };
}
