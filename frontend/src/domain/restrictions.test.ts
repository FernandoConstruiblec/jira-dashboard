import { describe, expect, it } from 'vitest';
import { EMPTY_FILTERS, NONE } from './filters';
import { buildModel } from './model';
import { daysOpen, filterRestrictions, parseRestrictionSprint, sortRestrictions, summarizeRestrictions } from './restrictions';
import { blocks, config, done, epic, issue, restriction, snapshot, sprint } from './testkit';

const model = buildModel(
  snapshot(
    [
      epic('SGCC-1', null, null),
      issue({ key: 'SGCC-7', parentKey: 'SGCC-1' }),
      restriction('SGCC-20', 'SGCC-7', { created: '2026-11-02T00:00:00.000Z' }),
      restriction('SGCC-21', 'SGCC-7', {
        ...done('SGCC'),
        created: '2026-10-01T00:00:00.000Z',
        statusCategoryChanged: '2026-10-11T00:00:00.000Z',
      }),
      issue({ key: 'CSE-5' }),
      restriction('CSE-6', 'CSE-5', { created: '2026-10-20T00:00:00.000Z' }),
    ],
    [],
    {},
    '2026-11-12T12:00:00.000Z',
  ),
);

describe('vista de restricciones', () => {
  it('ordena primero las abiertas y luego por fecha de creación', () => {
    expect(sortRestrictions(model.restrictions).map((r) => r.key)).toEqual(['CSE-6', 'SGCC-20', 'SGCC-21']);
  });

  it('cuenta días abierta hasta hoy o hasta la resolución', () => {
    const by = Object.fromEntries(model.restrictions.map((r) => [r.key, daysOpen(r, model.generatedAt)]));
    expect(by['SGCC-20']).toBe(10);
    expect(by['SGCC-21']).toBe(10);
  });

  it('filtra por proyecto y épico', () => {
    expect(filterRestrictions(model, { ...EMPTY_FILTERS, project: 'CSE' }).map((r) => r.key)).toEqual(['CSE-6']);
    expect(filterRestrictions(model, { ...EMPTY_FILTERS, epic: 'SGCC-1' }).map((r) => r.key)).toEqual(['SGCC-20', 'SGCC-21']);
    expect(filterRestrictions(model, { ...EMPTY_FILTERS, epic: NONE }).map((r) => r.key)).toEqual(['CSE-6']);
  });

  it('resume abiertas y resueltas', () => {
    const s = summarizeRestrictions(model.restrictions);
    expect(s).toMatchObject({ total: 3, open: 2, resolved: 1 });
    expect(s.counts.POR_HACER).toBe(2);
  });
});

describe('restricciones descartadas por etiqueta', () => {
  it('omite las etiquetadas solo en el proyecto que lo configura, también si son actividades que bloquean', () => {
    const cfg = {
      ...config,
      projects: config.projects.map((p) => (p.key === 'SGCC' ? { ...p, excludeLabels: ['no-se-hara'] } : p)),
    };
    const labels = ['No-se-hara'];
    const m = buildModel(
      snapshot(
        [
          issue({ key: 'SGCC-7' }),
          restriction('SGCC-20', 'SGCC-7', { labels }),
          restriction('SGCC-21', 'SGCC-7', { labels: ['Resp_angela'] }),
          issue({ key: 'SGCC-30', labels, links: [blocks('SGCC-7')] }),
          issue({ key: 'CSE-5' }),
          restriction('CSE-6', 'CSE-5', { labels }),
        ],
        [],
        {},
        undefined,
        cfg,
      ),
    );
    expect(m.restrictions.map((r) => r.key)).toEqual(['CSE-6', 'SGCC-21']);
    expect(m.units.map((u) => u.key)).not.toContain('SGCC-30');
  });
});

describe('filtro por sprint', () => {
  const m = buildModel(
    snapshot(
      [
        epic('SGCC-1', null, null),
        issue({ key: 'SGCC-7', parentKey: 'SGCC-1', sprintIds: [10] }),
        issue({ key: 'SGCC-8', parentKey: 'SGCC-1', sprintIds: [11] }),
        issue({ key: 'SGCC-9', parentKey: 'SGCC-1' }),
        // Subtarea de restricción: hereda el sprint de su padre.
        restriction('SGCC-20', 'SGCC-7'),
        // HU del sprint 10 que bloquea a otra del sprint 11 (futuro).
        issue({ key: 'SGCC-30', parentKey: 'SGCC-1', sprintIds: [10], links: [blocks('SGCC-8')] }),
        // Restricción suelta, sin sprint, que bloquea a una HU sin sprint.
        restriction('SGCC-40', null, { links: [blocks('SGCC-9')] }),
      ],
      [sprint({ id: 10, projectKey: 'SGCC', state: 'active' }), sprint({ id: 11, projectKey: 'SGCC', state: 'future' })],
    ),
  );
  const keys = (s: ReturnType<typeof parseRestrictionSprint>) => filterRestrictions(m, EMPTY_FILTERS, s).map((r) => r.key);

  it('una restricción pertenece a sus sprints y a los de lo que bloquea', () => {
    const r30 = m.restrictions.find((r) => r.key === 'SGCC-30')!;
    expect(r30.ownSprintIds).toEqual([10]);
    expect(r30.sprintIds).toEqual([10, 11]);
    expect(m.restrictions.find((r) => r.key === 'SGCC-20')!.ownSprintIds).toEqual([10]);
  });

  it('filtra por sprint concreto, sprints activos o sin sprint', () => {
    expect(keys(null)).toEqual(['SGCC-20', 'SGCC-30', 'SGCC-40']);
    expect(keys(10)).toEqual(['SGCC-20', 'SGCC-30']);
    expect(keys(11)).toEqual(['SGCC-30']);
    expect(keys('activos')).toEqual(['SGCC-20', 'SGCC-30']);
    expect(keys('ninguno')).toEqual(['SGCC-40']);
  });

  it('lee el parámetro de la URL', () => {
    expect(parseRestrictionSprint(null)).toBeNull();
    expect(parseRestrictionSprint('779')).toBe(779);
    expect(parseRestrictionSprint('activos')).toBe('activos');
    expect(parseRestrictionSprint('x')).toBeNull();
  });
});
