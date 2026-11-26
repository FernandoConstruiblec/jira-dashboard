import { describe, expect, it } from 'vitest';
import { EMPTY_FILTERS } from './filters';
import { buildModel } from './model';
import { peopleRows, peopleSprintRows } from './people';
import { sprintMetrics } from './sprints';
import { ANGEL, configAllPeople, done, FERNANDO, issue, OTRO, PAMELA, snapshot, sprint } from './testkit';

const issues = [

    // La historia está asignada a Pamela, pero las UE son sus subtareas.
    issue({ key: 'CSE-714', assignee: PAMELA }),
    issue({ key: 'CSE-715', level: 'subtask', parentKey: 'CSE-714', assignee: FERNANDO, ...done('CSE') }),
    issue({ key: 'CSE-716', level: 'subtask', parentKey: 'CSE-714', assignee: ANGEL }),
    issue({ key: 'SGCC-7', assignee: FERNANDO }),
    issue({ key: 'SGCC-8' }),
    issue({ key: 'CSE-1', assignee: OTRO, ...done('CSE') }),
];

// Sin nadie en includeInMetrics: se cuentan todas las personas (comportamiento anterior).
const model = buildModel(snapshot(issues, [], {}, undefined, configAllPeople));

describe('avance por persona', () => {
  it('usa el responsable de cada UE y no el de la historia padre', () => {
    const rows = peopleRows(model, EMPTY_FILTERS, false);
    const pam = rows.find((r) => r.id === 'pam')!;
    expect(pam.total).toBe(0);
    const fer = rows.find((r) => r.id === 'fer')!;
    expect(fer.total).toBe(2);
    expect(fer.completedPct).toBe(50);
  });

  it('separa la carga por proyecto', () => {
    const fer = peopleRows(model, EMPTY_FILTERS, false).find((r) => r.id === 'fer')!;
    expect(fer.byProject).toEqual({ SGCC: { total: 1, completed: 0 }, CSE: { total: 1, completed: 1 } });
  });

  it('muestra las actividades sin asignar en su propia fila', () => {
    const rows = peopleRows(model, EMPTY_FILTERS, false);
    expect(rows.at(-1)).toMatchObject({ unassigned: true, total: 1, name: 'Sin asignar' });
  });

  it('ordena primero a las personas destacadas y luego al resto del equipo', () => {
    const names = peopleRows(model, EMPTY_FILTERS, false).map((r) => r.id);
    expect(names).toEqual(['fer', 'ang', 'pam', 'otro', 'unassigned']);
  });

  it('con "solo equipo" oculta a quienes no están configurados', () => {
    const ids = peopleRows(model, EMPTY_FILTERS, true).map((r) => r.id);
    expect(ids).toEqual(['fer', 'ang', 'pam', 'unassigned']);
  });

  it('el total por persona más sin asignar es igual al total de UE', () => {
    const rows = peopleRows(model, EMPTY_FILTERS, false);
    expect(rows.reduce((a, r) => a + r.total, 0)).toBe(model.units.length);
  });
});

describe('personas en sprints combinados', () => {
  const S = sprint({ id: 10, projectKey: 'SGCC', state: 'active', startDate: '2026-11-05T00:00:00.000Z' });
  const C = sprint({ id: 20, projectKey: 'CSE', state: 'active', startDate: '2026-11-05T00:00:00.000Z' });
  const OLD = sprint({ id: 21, projectKey: 'CSE', state: 'closed', startDate: '2026-10-20T00:00:00.000Z', completeDate: '2026-11-01T00:00:00.000Z' });
  const mdl = buildModel(
    snapshot(
      [
        issue({ key: 'SGCC-1', assignee: FERNANDO, sprintIds: [10], ...done('SGCC') }),
        issue({ key: 'SGCC-2', assignee: ANGEL, sprintIds: [10] }),
        issue({ key: 'CSE-1', assignee: FERNANDO, sprintIds: [20] }),
        issue({ key: 'CSE-2', sprintIds: [20] }),
        // Otro sprint de CSE: no entra en la combinación.
        issue({ key: 'CSE-3', assignee: FERNANDO, sprintIds: [21], ...done('CSE') }),
      ],
      [S, C, OLD],
      // SGCC-1 se terminó dentro del sprint (si no, contaría como ya completada al entrar).
      { 'SGCC-1': [{ at: '2026-11-08T00:00:00.000Z', field: 'status', from: '10216', to: '10219' }] },
    ),
  );
  const parts = [10, 20].map((id) => sprintMetrics(mdl, mdl.sprintById.get(id)!));
  const rows = peopleSprintRows(mdl, parts, true);
  const by = Object.fromEntries(rows.map((r) => [r.id, r.combined]));

  it('suma las actividades de la persona en el sprint elegido de cada proyecto', () => {
    expect(by.fer.total).toBe(2);
    expect(by.fer.completed).toBe(1);
    expect(by.fer.pct).toBe(50);
    expect(by.fer.parts.map((m) => m.total)).toEqual([1, 1]);
  });

  it('incluye Sin asignar y solo a las personas que cuentan en las métricas', () => {
    expect(by.unassigned.total).toBe(1);
    expect(rows.map((r) => r.id)).toEqual(['fer', 'ang', 'unassigned']);
  });

  it('sin includeInMetrics incluye también a quien no tiene actividades', () => {
    const all = buildModel(snapshot([], [S, C, OLD], {}, undefined, configAllPeople));
    const empty = peopleSprintRows(all, [10, 20].map((id) => sprintMetrics(all, all.sprintById.get(id)!)), true);
    const pam = empty.find((r) => r.id === 'pam')!;
    expect(pam.combined.total).toBe(0);
    expect(pam.combined.pct).toBeNull();
  });

  it('el total de personas coincide con el sprint combinado', () => {
    expect(rows.reduce((a, r) => a + r.combined.total, 0)).toBe(4);
  });
});

describe('personas incluidas en las métricas', () => {
  // La configuración de prueba marca a Fernando y Angel con includeInMetrics.
  const filtered = buildModel(snapshot(issues));

  it('solo muestra a las personas incluidas y Sin asignar, aunque se pida ver a todos', () => {
    expect(peopleRows(filtered, EMPTY_FILTERS, false).map((r) => r.id)).toEqual(['fer', 'ang', 'unassigned']);
    expect(peopleRows(filtered, EMPTY_FILTERS, true).map((r) => r.id)).toEqual(['fer', 'ang', 'unassigned']);
  });

  it('el total por persona sigue cuadrando con las UE contadas', () => {
    const rows = peopleRows(filtered, EMPTY_FILTERS, false);
    expect(rows.reduce((a, r) => a + r.total, 0)).toBe(filtered.units.length);
    expect(filtered.units.length).toBe(4);
  });

  it('sin includeUnassigned no aparece la fila Sin asignar', () => {
    const snap = snapshot(issues);
    snap.config = { ...snap.config, includeUnassigned: false };
    const m = buildModel(snap);
    expect(peopleRows(m, EMPTY_FILTERS, false).map((r) => r.id)).toEqual(['fer', 'ang']);
    expect(m.excluded.otherAssignees).toBe(2);
  });
});
