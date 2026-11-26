import { describe, expect, it } from 'vitest';
import { EMPTY_FILTERS, NONE } from './filters';
import { buildModel } from './model';
import { daysOpen, filterRestrictions, sortRestrictions, summarizeRestrictions } from './restrictions';
import { done, epic, issue, restriction, snapshot } from './testkit';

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
