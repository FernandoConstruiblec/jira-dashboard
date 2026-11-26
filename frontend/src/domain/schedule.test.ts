import { describe, expect, it } from 'vitest';
import { EMPTY_FILTERS } from './filters';
import { buildModel } from './model';
import { expectedProgress, todayInEcuador } from './schedule';
import { epic, snapshot } from './testkit';

// SGCC-1: lun 2 a vie 13 de nov (10 días hábiles). SGCC-2: lun 16 a jue 19 (4). SGCC-3: sin fechas.
const model = buildModel(
  snapshot([
    epic('SGCC-1', '2026-11-02', '2026-11-13'),
    epic('SGCC-2', '2026-11-16', '2026-11-19'),
    epic('SGCC-3', null, null),
    epic('CSE-1', '2026-11-02', '2026-11-06'),
  ]),
);
const sgcc = { ...EMPTY_FILTERS, project: 'SGCC' };

describe('avance esperado por calendario', () => {
  it('cuenta los días transcurridos hasta ayer de cada épico', () => {
    // Hoy lunes 9: transcurrieron 5 días de SGCC-1; SGCC-2 no ha empezado.
    const e = expectedProgress(model, sgcc, '2026-11-09');
    expect(e.elapsedDays).toBe(5);
    expect(e.totalDays).toBe(14);
    expect(e.epicsCounted).toBe(2);
    expect(e.pct).toBeCloseTo((5 / 14) * 100);
  });

  it('no pasa del vencimiento ni del 100 %', () => {
    const e = expectedProgress(model, sgcc, '2026-12-01');
    expect(e.elapsedDays).toBe(14);
    expect(e.pct).toBe(100);
  });

  it('antes de empezar es 0 % y sin épicos con duración no es calculable', () => {
    expect(expectedProgress(model, sgcc, '2026-11-02').pct).toBe(0);
    expect(expectedProgress(model, { ...sgcc, epic: 'SGCC-3' }, '2026-11-09').pct).toBeNull();
  });

  it('usa la fecha de Ecuador', () => {
    expect(todayInEcuador(new Date('2026-11-27T03:00:00Z'))).toBe('2026-11-26');
  });
});
