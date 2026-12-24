import { describe, expect, it } from 'vitest';
import { durationDays } from './dates';
import { buildModel } from './model';
import { ANGEL, blocks, config, configAllPeople, epic, FERNANDO, issue, OTRO, PAMELA, done, restriction, snapshot, sprint } from './testkit';

describe('unidades de ejecución', () => {
  const model = buildModel(
    snapshot(
      [
        epic('SGCC-1', '2026-10-29', '2026-11-06'),
        issue({ key: 'SGCC-7', parentKey: 'SGCC-1' }),
        issue({ key: 'SGCC-8', parentKey: 'SGCC-1', sprintIds: [739] }),
        issue({ key: 'SGCC-9', level: 'subtask', parentKey: 'SGCC-8', sprintIds: [739] }),
        issue({ key: 'SGCC-10', level: 'subtask', parentKey: 'SGCC-8', sprintIds: [739] }),
        epic('CSE-670', null, null),
        // En el Prototipo las tareas también tienen subtareas.
        issue({ key: 'CSE-714', typeName: 'Tarea', parentKey: 'CSE-670' }),
        issue({ key: 'CSE-715', level: 'subtask', parentKey: 'CSE-714' }),
        issue({ key: 'CSE-1', typeName: 'Error' }),
      ],
      [sprint({ id: 739, projectKey: 'SGCC' })],
    ),
  );
  const keys = model.units.map((u) => u.key);

  it('usa las subtareas cuando existen y la historia cuando no', () => {
    expect(keys).toContain('SGCC-7');
    expect(keys).toContain('SGCC-9');
    expect(keys).toContain('SGCC-10');
    expect(keys).not.toContain('SGCC-8');
  });

  it('trata igual a tareas y errores', () => {
    expect(keys).toContain('CSE-715');
    expect(keys).not.toContain('CSE-714');
    expect(keys).toContain('CSE-1');
  });

  it('no cuenta épicos como actividades', () => {
    expect(keys).not.toContain('SGCC-1');
    expect(model.units).toHaveLength(5);
  });

  it('las subtareas heredan el épico y la pertenencia a sprint del padre', () => {
    const st = model.unitByKey.get('SGCC-9')!;
    expect(st.epicKey).toBe('SGCC-1');
    expect(st.membershipKey).toBe('SGCC-8');
    expect(model.unitByKey.get('CSE-715')!.epicKey).toBe('CSE-670');
    expect(model.unitByKey.get('CSE-1')!.epicKey).toBeNull();
  });

  it('enlaza cada épico con sus unidades', () => {
    expect(model.epicByKey.get('SGCC-1')!.unitKeys).toEqual(['SGCC-7', 'SGCC-9', 'SGCC-10']);
  });
});

describe('exclusiones', () => {
  const model = buildModel(
    snapshot(
      [
        epic('CSE-90', '2026-02-18', '2026-03-01'),
        issue({ key: 'CSE-91', parentKey: 'CSE-90', sprintIds: [201] }),
        issue({ key: 'CSE-92', sprintIds: [201] }),
        issue({ key: 'CSE-93', sprintIds: [201, 102] }),
        issue({ key: 'CSE-94' }),
      ],
      [
        sprint({ id: 201, projectKey: 'CSE', name: 'Sprint IoT-1' }),
        sprint({ id: 102, projectKey: 'CSE', name: 'Sprint 1' }),
      ],
    ),
  );

  it('excluye los épicos configurados con todo lo que cuelga de ellos', () => {
    expect(model.epicByKey.has('CSE-90')).toBe(false);
    expect(model.unitByKey.has('CSE-91')).toBe(false);
  });

  it('excluye actividades sin épico que solo estuvieron en sprints excluidos', () => {
    expect(model.unitByKey.has('CSE-92')).toBe(false);
    expect(model.unitByKey.has('CSE-93')).toBe(true);
    expect(model.unitByKey.get('CSE-93')!.sprintIds).toEqual([102]);
    expect(model.unitByKey.has('CSE-94')).toBe(true);
  });

  it('excluye los sprints que coinciden con el patrón', () => {
    expect(model.sprints.map((s) => s.id)).toEqual([102]);
    expect(model.excluded).toEqual({ issues: 2, epics: 1, sprints: 1, otherAssignees: 0 });
  });
});

describe('estados', () => {
  it('mapea por ID de estado y marca los no configurados', () => {
    const model = buildModel(
      snapshot([
        issue({ key: 'CSE-1', statusId: '10183', statusName: 'Validaciòn Tècnica' }),
        issue({ key: 'CSE-2', statusId: '99999', statusName: 'Bloqueada' }),
      ]),
    );
    expect(model.unitByKey.get('CSE-1')!.category).toBe('VALIDACION_TECNICA');
    expect(model.unitByKey.get('CSE-2')!.category).toBe('SIN_MAPEAR');
    expect(model.unmappedStatuses).toEqual([{ projectKey: 'CSE', statusId: '99999', statusName: 'Bloqueada', units: 1 }]);
  });
});

describe('duración de épicos', () => {
  it('cuenta días hábiles incluyendo inicio y fin', () => {
    // jue 29-oct a vie 6-nov 2026
    expect(durationDays('2026-10-29', '2026-11-06', 'businessDays')).toBe(7);
    expect(durationDays('2026-10-29', '2026-11-06', 'calendarDays')).toBe(9);
  });

  it('descuenta feriados configurados', () => {
    expect(durationDays('2026-10-29', '2026-11-06', 'businessDays', ['2026-11-02', '2026-11-03'])).toBe(5);
  });

  it('no inventa duración si falta una fecha o están invertidas', () => {
    expect(durationDays(null, '2026-11-06', 'businessDays')).toBeNull();
    expect(durationDays('2026-11-06', null, 'businessDays')).toBeNull();
    expect(durationDays('2026-11-06', '2026-11-01', 'businessDays')).toBeNull();
  });

  it('usa los feriados de la configuración al pesar los épicos', () => {
    const snap = snapshot([epic('SGCC-1', '2026-10-29', '2026-11-06')]);
    snap.config = {
      ...snap.config,
      duration: { mode: 'businessDays', holidays: [{ date: '2026-11-02', name: 'Difuntos' }, { date: '2026-11-03', name: 'Cuenca' }] },
    };
    expect(buildModel(snap).epicByKey.get('SGCC-1')!.duration).toBe(5);
  });

  it('marca el motivo cuando un épico no tiene duración', () => {
    const model = buildModel(
      snapshot([
        epic('SGCC-1', null, null),
        epic('SGCC-2', '2026-11-01', null),
        epic('SGCC-3', '2026-11-09', '2026-11-01'),
      ]),
    );
    expect(model.epics.map((e) => e.durationIssue)).toEqual(['sin-fechas', 'solo-inicio', 'fechas-invertidas']);
  });
});

describe('razón de no cumplimiento', () => {
  const model = buildModel(
    snapshot([
      epic('SGCC-1', '2026-10-29', '2026-11-06'),
      issue({ key: 'SGCC-40', parentKey: 'SGCC-1', nonComplianceReason: 'Falta información del cliente' }),
      issue({ key: 'SGCC-41', level: 'subtask', parentKey: 'SGCC-40' }),
      issue({ key: 'SGCC-42', level: 'subtask', parentKey: 'SGCC-40', nonComplianceReason: 'Propia' }),
      issue({ key: 'SGCC-43', parentKey: 'SGCC-1' }),
    ]),
  );
  const reason = (k: string) => model.units.find((u) => u.key === k)?.nonComplianceReason;

  it('las subtareas sin razón propia usan la de su HU', () => {
    expect(reason('SGCC-41')).toBe('Falta información del cliente');
    expect(reason('SGCC-42')).toBe('Propia');
    expect(reason('SGCC-43')).toBeNull();
  });
});

describe('HU que bloquean a otras', () => {
  const model = buildModel(
    snapshot([
      epic('SGCC-1', '2026-10-29', '2026-11-06'),
      issue({ key: 'SGCC-30', parentKey: 'SGCC-1', labels: ['Juan_Perez'], links: [blocks('SGCC-31')] }),
      issue({ key: 'SGCC-31', parentKey: 'SGCC-1' }),
      issue({ key: 'SGCC-32', parentKey: 'SGCC-1', links: [{ type: 'Blocks', direction: 'inward', label: 'is blocked by', key: 'SGCC-30' }] }),
    ]),
  );

  it('se listan como restricciones de tipo bloqueo y siguen siendo actividades', () => {
    expect(model.restrictions.map((r) => [r.key, r.kind])).toEqual([['SGCC-30', 'bloqueo']]);
    const r = model.restrictions[0];
    expect(r.restricts.map((t) => [t.key, t.via])).toEqual([['SGCC-31', 'vinculo']]);
    expect(r.epicKey).toBe('SGCC-1');
    expect(r.labels).toEqual(['Juan_Perez']);
    expect(model.units.map((u) => u.key)).toContain('SGCC-30');
  });
});

describe('restricciones', () => {
  const model = buildModel(
    snapshot(
      [
        epic('SGCC-1', '2026-10-29', '2026-11-06'),
        // Historia cuya única hija es una restricción: sigue siendo su propia UE.
        issue({ key: 'SGCC-7', parentKey: 'SGCC-1', sprintIds: [739], assignee: FERNANDO }),
        restriction('SGCC-20', 'SGCC-7', { typeName: 'restricción', assignee: PAMELA, links: [blocks('SGCC-8'), blocks('SGCC-7')] }),
        // Historia con subtarea real y una restricción: la UE es solo la subtarea.
        issue({ key: 'SGCC-8', parentKey: 'SGCC-1', typeName: 'Tarea' }),
        issue({ key: 'SGCC-9', level: 'subtask', parentKey: 'SGCC-8', assignee: ANGEL }),
        restriction('SGCC-21', 'SGCC-8', { ...done('SGCC'), statusCategoryChanged: '2026-10-05T00:00:00.000Z' }),
        // Restricción que no es subtarea: solo vale lo que bloquea por vínculo.
        restriction('SGCC-22', null, {
          links: [blocks('SGCC-9'), { type: 'Blocks', direction: 'inward', label: 'is blocked by', key: 'SGCC-7' }],
        }),
        // Restricción bajo un épico excluido: queda fuera como cualquier otra incidencia.
        epic('CSE-90', null, null),
        issue({ key: 'CSE-91', parentKey: 'CSE-90' }),
        restriction('CSE-92', 'CSE-91'),
      ],
      [sprint({ id: 739, projectKey: 'SGCC' })],
    ),
  );
  const keys = model.units.map((u) => u.key);

  it('no cuenta las restricciones como actividades', () => {
    expect(keys).not.toContain('SGCC-20');
    expect(keys).not.toContain('SGCC-21');
    expect(keys).not.toContain('SGCC-22');
    expect(model.epicByKey.get('SGCC-1')!.unitKeys).toEqual(['SGCC-7', 'SGCC-9']);
  });

  it('una historia cuyas únicas hijas son restricciones es su propia UE', () => {
    expect(keys).toContain('SGCC-7');
    expect(keys).not.toContain('SGCC-8');
  });

  it('reconoce el tipo sin distinguir mayúsculas ni tildes', () => {
    expect(model.restrictions.map((r) => r.key)).toEqual(['SGCC-20', 'SGCC-21', 'SGCC-22']);
  });

  it('resuelve lo restringido desde el padre y los vínculos "bloquea", sin repetir', () => {
    const r = model.restrictions.find((x) => x.key === 'SGCC-20')!;
    expect(r.restricts.map((t) => [t.key, t.via])).toEqual([
      ['SGCC-7', 'padre'],
      ['SGCC-8', 'vinculo'],
    ]);
    expect(r.restricts[0]).toMatchObject({ typeName: 'Historia', category: 'POR_HACER', epicKey: 'SGCC-1', assignee: FERNANDO });
    expect(r.epicKey).toBe('SGCC-1');
    expect(r.sprintIds).toEqual([739]);
    expect(r.assignee).toEqual(PAMELA);
  });

  it('una restricción suelta usa solo los vínculos salientes', () => {
    const r = model.restrictions.find((x) => x.key === 'SGCC-22')!;
    expect(r.restricts.map((t) => t.key)).toEqual(['SGCC-9']);
    expect(r.epicKey).toBe('SGCC-1');
  });

  it('mapea el estado como el resto de incidencias', () => {
    const r = model.restrictions.find((x) => x.key === 'SGCC-21')!;
    expect(r.category).toBe('COMPLETADA');
    expect(r.statusCategoryChanged).toBe(Date.parse('2026-10-05T00:00:00.000Z'));
  });

  it('aplica las exclusiones de épicos', () => {
    expect(model.restrictions.some((r) => r.key === 'CSE-92')).toBe(false);
    expect(model.excluded.issues).toBe(2); // CSE-91 y su restricción
  });

  it('no aplica el filtro de personas a las restricciones', () => {
    // SGCC-20 está asignada a Pamela, que no cuenta en las métricas.
    expect(model.restrictions.find((x) => x.key === 'SGCC-20')).toBeDefined();
    expect(model.excluded.otherAssignees).toBe(0);
  });
});

describe('restricciones por título', () => {
  const sub = (key: string, summary: string, extra = {}) =>
    issue({ key, summary, level: 'subtask', typeName: 'Subtask', parentKey: 'SGCC-7', ...extra });
  const model = buildModel(
    snapshot([
      issue({ key: 'SGCC-7' }),
      sub('SGCC-20', '🔒 Restricción · Pedir el logo al PO', { labels: ['restriccion', 'Resp_angela'] }),
      sub('SGCC-21', 'RESTRICCION: acceso a Auth0'),
      sub('SGCC-22', 'Restricciones del Sprint 1'),
      sub('SGCC-23', 'Enviar tarifa y restricción a las OTAs'),
    ]),
  );

  it('reconoce el singular al inicio, con emoji o sin tilde, y no lo cuenta como actividad', () => {
    expect(model.restrictions.map((r) => [r.key, r.kind, r.restricts[0].key])).toEqual([
      ['SGCC-20', 'tipo', 'SGCC-7'],
      ['SGCC-21', 'tipo', 'SGCC-7'],
    ]);
    expect(model.units.map((u) => u.key)).toEqual(['SGCC-22', 'SGCC-23']);
  });

  it('no toma la etiqueta «restriccion» como encargado', () => {
    expect(model.restrictions[0].labels).toEqual(['Resp_angela']);
  });
});

describe('personas incluidas en las métricas', () => {
  const issues = [
    epic('SGCC-1', '2026-10-29', '2026-11-06'),
    issue({ key: 'SGCC-7', parentKey: 'SGCC-1', assignee: FERNANDO }),
    issue({ key: 'SGCC-8', parentKey: 'SGCC-1', assignee: PAMELA }),
    issue({ key: 'SGCC-9', parentKey: 'SGCC-1', assignee: OTRO }),
    issue({ key: 'SGCC-10', parentKey: 'SGCC-1' }),
    issue({ key: 'CSE-1', assignee: PAMELA }),
    issue({ key: 'CSE-2', level: 'subtask', parentKey: 'CSE-1', assignee: ANGEL }),
  ];

  it('deja fuera las UE de otras personas y las cuenta aparte', () => {
    const model = buildModel(snapshot(issues));
    expect(model.units.map((u) => u.key)).toEqual(['CSE-2', 'SGCC-7', 'SGCC-10']);
    expect(model.epicByKey.get('SGCC-1')!.unitKeys).toEqual(['SGCC-7', 'SGCC-10']);
    expect(model.excluded.otherAssignees).toBe(2);
    expect(model.excluded.issues).toBe(0);
    expect(model.metricsFilterActive).toBe(true);
    expect(model.metricsPeople.map((p) => p.accountId)).toEqual(['fer', 'ang']);
  });

  it('mantiene las UE sin asignar solo con includeUnassigned', () => {
    const snap = snapshot(issues);
    snap.config = { ...snap.config, includeUnassigned: false };
    const model = buildModel(snap);
    expect(model.units.map((u) => u.key)).toEqual(['CSE-2', 'SGCC-7']);
    expect(model.excluded.otherAssignees).toBe(3);
    expect(model.countsUnassigned).toBe(false);
  });

  it('sin nadie en includeInMetrics se cuenta a todos', () => {
    const model = buildModel(snapshot(issues, [], {}, undefined, configAllPeople));
    expect(model.units).toHaveLength(5);
    expect(model.excluded.otherAssignees).toBe(0);
    expect(model.metricsFilterActive).toBe(false);
    expect(model.metricsPeople.map((p) => p.accountId)).toEqual(['fer', 'ang', 'pam', 'otro']);
  });
});

describe('etiquetas descartadas (excludeLabels)', () => {
  const cfg = {
    ...config,
    projects: config.projects.map((p) => (p.key === 'SGCC' ? { ...p, excludeLabels: ['no-se-hara'] } : p)),
  };
  const labels = ['no-se-hara'];
  const sub = (key: string, parentKey: string, extra = {}) => issue({ key, parentKey, level: 'subtask', ...extra });
  const m = buildModel(
    snapshot(
      [
        epic('SGCC-1', '2026-11-02', '2026-11-06'),
        epic('SGCC-2', '2026-11-09', '2026-11-10', { labels }),
        issue({ key: 'SGCC-10', parentKey: 'SGCC-1' }),
        issue({ key: 'SGCC-11', parentKey: 'SGCC-1', labels }),
        sub('SGCC-12', 'SGCC-11'), // hereda el descarte de su padre
        issue({ key: 'SGCC-13', parentKey: 'SGCC-1' }),
        sub('SGCC-14', 'SGCC-13', { labels }),
        sub('SGCC-15', 'SGCC-13'),
        issue({ key: 'SGCC-16', parentKey: 'SGCC-1' }), // todas sus subtareas descartadas: es su propia UE
        sub('SGCC-17', 'SGCC-16', { labels }),
        issue({ key: 'SGCC-20', parentKey: 'SGCC-2' }), // sin etiqueta, pero su épico la tiene
        issue({ key: 'CSE-1', labels }), // el otro proyecto no configura etiquetas
      ],
      [],
      {},
      undefined,
      cfg,
    ),
  );

  it('quita épicos y actividades etiquetados y lo que cuelga de ellos', () => {
    expect(m.epics.map((e) => e.key)).toEqual(['SGCC-1']);
    expect(m.units.map((u) => u.key)).toEqual(['CSE-1', 'SGCC-10', 'SGCC-15', 'SGCC-16']);
  });

  it('cuenta cada incidencia excluida una sola vez', () => {
    expect(m.excluded).toMatchObject({ epics: 1, issues: 5 });
  });
});
