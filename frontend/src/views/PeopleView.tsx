import { useMemo, useState } from 'react';
import { GroupedBars, PercentBars, StatusStackedBars } from '../components/charts';
import { CombinedSprintPicker, useCombinedSprints } from '../components/CombinedSprintPicker';
import { FilterBar } from '../components/FilterBar';
import { IssueLink } from '../components/IssueLink';
import { Badge, Card, Kpi, Notice, ProgressBar, Swatch, TableScroll } from '../components/ui';
import { useFilters } from '../data';
import { CATEGORY_LABEL, visibleCategories } from '../domain/categories';
import { formatDate, formatDateTime } from '../domain/dates';
import { unitMatches } from '../domain/filters';
import type { Model } from '../domain/model';
import { peopleRows, peopleSprintRows, type PersonSprintRow } from '../domain/people';
import { sprintMetrics, type SprintUnit } from '../domain/sprints';
import { fmtInt, fmtPct, plural } from '../format';
import { projectColor } from '../theme';
import { CategoryTag, JOIN_LABEL } from './SprintsView';

type Mode = 'todo' | 'sprints';
const MODE_PARAM = 'ver';
const DETAIL_PARAM = 'persona-sprint';

const personLabel = (r: { name: string; role: string | null }) => (r.role ? `${r.name} · ${r.role}` : r.name);

function ModeTabs({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) {
  const tabs: { key: Mode; label: string }[] = [
    { key: 'todo', label: 'Todo el proyecto' },
    { key: 'sprints', label: 'Sprints elegidos' },
  ];
  return (
    <div role="tablist" aria-label="Ver" className="inline-flex rounded-lg border border-line bg-surface p-0.5">
      {tabs.map((t) => (
        <button
          key={t.key}
          role="tab"
          aria-selected={mode === t.key}
          onClick={() => onChange(t.key)}
          className={`rounded-md px-3 py-1.5 text-sm ${mode === t.key ? 'bg-surface-2 font-medium text-ink' : 'text-ink-2 hover:text-ink'}`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function PeopleView({ model }: { model: Model }) {
  const { params, setParams } = useFilters();
  const [teamOnly, setTeamOnly] = useState(true);
  const mode: Mode = params.get(MODE_PARAM) === 'sprints' ? 'sprints' : 'todo';
  const setMode = (m: Mode) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        if (m === 'todo') n.delete(MODE_PARAM);
        else n.set(MODE_PARAM, m);
        return n;
      },
      { replace: true },
    );

  return (
    <div className="space-y-4">
      {/* En "Sprints elegidos" el estado se mide al cierre de cada sprint: el filtro de estado no aplica. */}
      <FilterBar model={model} hide={mode === 'sprints' ? ['person', 'category'] : ['person']} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <ModeTabs mode={mode} onChange={setMode} />
        {/* Con personas incluidas en las métricas, el dashboard ya solo tiene sus actividades. */}
        {!model.metricsFilterActive && (
          <label className="flex items-center gap-2 text-sm text-ink-2">
            <input type="checkbox" checked={teamOnly} onChange={(e) => setTeamOnly(e.target.checked)} />
            Solo el equipo configurado
          </label>
        )}
      </div>
      <p className="text-xs text-ink-2">
        Responsable = campo Assignee actual de cada actividad (la subtarea, no su historia).{' '}
        {model.metricsFilterActive &&
          `Solo cuentan ${model.metricsPeople.map((p) => p.name).join(', ')}${model.countsUnassigned ? ' y las actividades sin asignar' : ''}. `}
        {mode === 'todo'
          ? 'Todas las actividades, en el estado que tienen hoy.'
          : 'Solo las actividades del sprint elegido de cada proyecto, con el estado al cierre (o el actual si el sprint sigue activo).'}
      </p>

      {mode === 'todo' ? <WholeProjectPeople model={model} teamOnly={teamOnly} /> : <SprintPeople model={model} teamOnly={teamOnly} />}

      {!teamOnly && !model.metricsFilterActive && (
        <Notice>
          Se muestran también personas fuera del equipo configurado que tienen actividades asignadas en el alcance del
          dashboard.
        </Notice>
      )}
    </div>
  );
}

/** Carga y avance por persona sobre todas las actividades, con su estado actual. */
function WholeProjectPeople({ model, teamOnly }: { model: Model; teamOnly: boolean }) {
  const { filters } = useFilters();
  const rows = peopleRows(model, filters, teamOnly);
  const categories = visibleCategories(rows.map((r) => r.counts), model.config);
  const projects = model.projects.filter((p) => !filters.project || p.key === filters.project);
  const focus = rows.filter((r) => r.focus);

  return (
    <>
      {focus.length > 0 && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {focus.flatMap((r) => [
            <Kpi key={`${r.id}-p`} label={`${r.name}: avance`} value={fmtPct(r.completedPct)} hint={`${fmtInt(r.counts.COMPLETADA)} de ${fmtInt(r.total)} actividades`} />,
            <Kpi
              key={`${r.id}-c`}
              label={`${r.name}: carga abierta`}
              value={fmtInt(r.total - r.counts.COMPLETADA)}
              hint={projects.map((p) => `${p.label} ${fmtInt(r.byProject[p.key].total - r.byProject[p.key].completed)}`).join(' · ')}
            />,
          ])}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card title="Avance individual" subtitle="Actividades completadas / actividades asignadas.">
          <PercentBars
            labelWidth={190}
            seriesName="Avance"
            rows={rows.map((r) => ({
              id: r.id,
              label: personLabel(r),
              value: r.completedPct,
              color: r.unassigned ? 'var(--muted)' : 'var(--accent)',
              detail: `${r.counts.COMPLETADA} de ${r.total}`,
            }))}
          />
        </Card>
        <Card title="Actividades por estado y persona">
          <StatusStackedBars
            labelWidth={190}
            categories={categories}
            rows={rows.map((r) => ({ id: r.id, label: personLabel(r), counts: r.counts }))}
          />
        </Card>
      </div>

      <Card title="Carga por proyecto" subtitle="Actividades asignadas a cada persona en cada proyecto (todas, incluidas las completadas).">
        <GroupedBars
          unit="count"
          labelWidth={190}
          series={projects.map((p) => ({ key: p.key, label: p.label, color: projectColor(p.key) }))}
          rows={rows.map((r) => ({ id: r.id, label: personLabel(r), values: Object.fromEntries(projects.map((p) => [p.key, r.byProject[p.key].total])) }))}
        />
      </Card>

      <Card title="Detalle de carga de trabajo">
        <TableScroll>
          <table className="data-table">
            <thead>
              <tr>
                <th>Persona</th>
                <th className="num">Asignadas</th>
                {categories.map((c) => (
                  <th key={c} className="num">
                    {c === 'POR_HACER' ? 'Pendientes' : CATEGORY_LABEL[c]}
                  </th>
                ))}
                <th className="num">Avance</th>
                {projects.map((p) => (
                  <th key={p.key} className="num" title="Completadas / asignadas">
                    {p.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap">
                    <span className={r.unassigned ? 'text-ink-2' : ''}>{r.name}</span>{' '}
                    {r.role && <Badge tone={r.focus ? 'accent' : 'neutral'}>{r.role}</Badge>}
                  </td>
                  <td className="num">{fmtInt(r.total)}</td>
                  {categories.map((c) => (
                    <td key={c} className="num">
                      {fmtInt(r.counts[c])}
                    </td>
                  ))}
                  <td className="num font-medium">{fmtPct(r.completedPct)}</td>
                  {projects.map((p) => (
                    <td key={p.key} className="num whitespace-nowrap">
                      {fmtInt(r.byProject[p.key].completed)} / {fmtInt(r.byProject[p.key].total)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      </Card>
    </>
  );
}

/** Lo mismo por persona, pero sumando el sprint elegido de cada proyecto, con el detalle de sus actividades. */
function SprintPeople({ model, teamOnly }: { model: Model; teamOnly: boolean }) {
  const { filters, params, setParams } = useFilters();
  const picker = useCombinedSprints(model);
  const choices = picker.choices.filter((c) => !filters.project || c.project.key === filters.project);
  const sprintKey = choices.map((c) => c.sprint?.id ?? 0).join(',');

  const parts = useMemo(() => {
    const include = (u: Parameters<typeof unitMatches>[0]) => unitMatches(u, filters, ['category', 'person']);
    return choices.flatMap(({ sprint }) => (sprint ? [sprintMetrics(model, sprint, include)] : []));
    // `choices` cambia de identidad en cada render; `sprintKey` resume su contenido.
  }, [model, filters, sprintKey]);

  const rows = peopleSprintRows(model, parts, teamOnly);
  const categories = visibleCategories(rows.map((r) => r.combined.counts), model.config);
  const anyStarted = parts.some((m) => m.mode !== 'planificado');
  const pct = (v: number | null) => (anyStarted ? fmtPct(v) : '—');
  const focus = rows.filter((r) => r.focus);
  // En los gráficos solo quien tiene actividades en estos sprints: las filas vacías son ruido.
  const charted = rows.filter((r) => r.combined.total > 0);

  const selectedId = params.get(DETAIL_PARAM);
  const selected = rows.find((r) => r.id === selectedId) ?? rows.find((r) => r.combined.total > 0) ?? null;
  const select = (id: string) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        n.set(DETAIL_PARAM, id);
        return n;
      },
      { replace: true },
    );

  return (
    <>
      <div className="rounded-xl border border-line bg-surface p-3">
        <CombinedSprintPicker model={model} choices={choices} choose={picker.choose} />
      </div>

      {parts.length === 0 ? (
        <p className="text-sm text-ink-2">Elige al menos un sprint.</p>
      ) : (
        <>
          {parts.some((m) => m.mode === 'planificado') && anyStarted && (
            <Notice>Los sprints futuros suman su alcance y su carga abierta, pero no cuentan en el avance ni en el cumplimiento.</Notice>
          )}

          {focus.length > 0 && (
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {focus.flatMap((r) => {
                const c = r.combined;
                // El avance solo cuenta sprints iniciados; el texto usa las mismas cifras.
                const started = c.parts.filter((m) => m.mode !== 'planificado');
                const done = started.reduce((a, m) => a + m.completed, 0);
                const total = started.reduce((a, m) => a + m.total, 0);
                return [
                  <Kpi key={`${r.id}-p`} label={`${r.name}: avance`} value={pct(c.pct)} hint={`${fmtInt(done)} de ${fmtInt(total)} actividades`} />,
                  <Kpi
                    key={`${r.id}-c`}
                    label={`${r.name}: carga abierta`}
                    value={fmtInt(c.total - c.completed)}
                    hint={c.parts.map((m) => `${m.sprint.projectLabel} ${fmtInt(m.total - m.completed)}`).join(' · ')}
                  />,
                ];
              })}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <Card title="Avance individual" subtitle="Completadas / alcance de cada persona en los sprints elegidos.">
              <PercentBars
                labelWidth={190}
                seriesName="Avance"
                rows={charted.map((r) => ({
                  id: r.id,
                  label: personLabel(r),
                  value: anyStarted ? r.combined.pct : null,
                  color: r.unassigned ? 'var(--muted)' : 'var(--accent)',
                  detail: `${r.combined.completed} de ${r.combined.total}`,
                }))}
              />
            </Card>
            <Card title="Actividades por estado y persona">
              <StatusStackedBars
                labelWidth={190}
                categories={categories}
                rows={charted.map((r) => ({ id: r.id, label: personLabel(r), counts: r.combined.counts }))}
              />
            </Card>
          </div>

          <Card title="Detalle por persona" subtitle="Selecciona una persona para ver sus historias, tareas y subtareas en estos sprints.">
            <TableScroll>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Persona</th>
                    {parts.map((m) => (
                      <th key={m.sprint.id} className="num" title={`Completadas / alcance en ${m.sprint.name}`}>
                        <span className="inline-flex items-center gap-1.5">
                          <Swatch color={projectColor(m.sprint.projectKey)} />
                          {m.sprint.projectLabel}
                        </span>
                      </th>
                    ))}
                    <th className="num" title="Comprometidas al inicio">Comprom.</th>
                    <th className="num" title="Arrastradas del sprint anterior">Arrastr.</th>
                    <th className="num" title="Agregadas después del inicio">Agreg.</th>
                    <th className="num" title="Retiradas o trasladadas durante el sprint">Retir.</th>
                    <th className="num">Alcance</th>
                    <th className="num">Completadas</th>
                    <th className="num">Avance</th>
                    <th className="num" title="Completadas de lo comprometido (comprometidas + arrastradas)">Cumpl. compromiso</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const c = r.combined;
                    return (
                      <tr key={r.id} onClick={() => select(r.id)} className={`cursor-pointer ${selected?.id === r.id ? 'bg-surface-2' : ''}`}>
                        <td className="whitespace-nowrap">
                          <button type="button" className={`text-left hover:underline ${r.unassigned ? 'text-ink-2' : 'text-accent'}`} onClick={() => select(r.id)}>
                            {r.name}
                          </button>{' '}
                          {r.role && <Badge tone={r.focus ? 'accent' : 'neutral'}>{r.role}</Badge>}
                        </td>
                        {c.parts.map((m) => (
                          <td key={m.sprint.id} className="num whitespace-nowrap">
                            {fmtInt(m.completed)} / {fmtInt(m.total)}
                          </td>
                        ))}
                        <td className="num">{fmtInt(c.committed)}</td>
                        <td className="num">{fmtInt(c.carried)}</td>
                        <td className="num">{fmtInt(c.added)}</td>
                        <td className="num">{c.removedKnown ? fmtInt(c.removed) : '—'}</td>
                        <td className="num">{fmtInt(c.total)}</td>
                        <td className="num">{fmtInt(c.completed)}</td>
                        <td className="num font-medium">
                          <div className="flex items-center justify-end gap-2">
                            <span className="w-12">{pct(c.pct)}</span>
                            <span className="hidden w-16 sm:block">
                              <ProgressBar value={anyStarted ? c.pct : null} label={`Avance de ${r.name}`} color={r.unassigned ? 'var(--muted)' : 'var(--accent)'} />
                            </span>
                          </div>
                        </td>
                        <td className="num">{pct(c.commitmentPct)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TableScroll>

            {selected && <PersonSprintDetail model={model} row={selected} anyStarted={anyStarted} />}
          </Card>
        </>
      )}
    </>
  );
}

function PersonSprintDetail({ model, row, anyStarted }: { model: Model; row: PersonSprintRow; anyStarted: boolean }) {
  const c = row.combined;
  const pct = (v: number | null) => (anyStarted ? fmtPct(v) : '—');
  const order: SprintUnit['join'][] = ['comprometida', 'arrastrada', 'agregada'];
  const scope = c.parts
    .flatMap((m) => m.scope.map((su) => ({ su, m })))
    .sort(
      (a, b) =>
        a.m.sprint.projectKey.localeCompare(b.m.sprint.projectKey) ||
        order.indexOf(a.su.join) - order.indexOf(b.su.join) ||
        a.su.unit.key.localeCompare(b.su.unit.key, undefined, { numeric: true }),
    );
  const removed = c.parts.flatMap((m) => m.removed.map((r) => ({ r, m })));
  const alreadyDone = c.parts.flatMap((m) => m.alreadyDone);

  return (
    <div className="mt-5 border-t border-line pt-4">
      <h3 className="mb-3 flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
        {row.name}
        {row.role && <Badge tone={row.focus ? 'accent' : 'neutral'}>{row.role}</Badge>}
        <span className="font-normal text-ink-2">· {c.parts.map((m) => m.sprint.name).join(' + ')}</span>
      </h3>

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        <Kpi label="Comprometidas al inicio" value={fmtInt(c.committed)} />
        <Kpi label="Arrastradas" value={fmtInt(c.carried)} hint="del sprint anterior" />
        <Kpi label="Agregadas después" value={fmtInt(c.added)} />
        <Kpi label="Retiradas / trasladadas" value={c.removedKnown ? fmtInt(c.removed) : '—'} hint="no cuentan en el alcance" />
        <Kpi label="Completadas" value={fmtInt(c.completed)} hint={`de ${fmtInt(c.total)} en el alcance`} />
        <Kpi label="Avance combinado" value={pct(c.pct)} />
        <Kpi label="Cumplimiento del compromiso" value={pct(c.commitmentPct)} />
      </div>

      {alreadyDone.length > 0 && (
        <div className="mb-3">
          <Notice>
            {plural(alreadyDone.length, 'actividad ya estaba completada', 'actividades ya estaban completadas')} al entrar al
            sprint y no se cuentan: {alreadyDone.map((u) => u.key).join(', ')}.
          </Notice>
        </div>
      )}

      <TableScroll>
        <table className="data-table">
          <thead>
            <tr>
              <th>Actividad</th>
              <th>Tipo</th>
              <th>Sprint</th>
              <th>Ingreso</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody>
            {scope.map(({ su, m }) => (
              <tr key={su.unit.key}>
                <td className="min-w-[18rem]">
                  <IssueLink model={model} issueKey={su.unit.key} /> <span className="text-ink-2">{su.unit.summary}</span>
                </td>
                <td className="whitespace-nowrap">
                  {su.unit.typeName}
                  {su.unit.parentKey && <span className="text-muted"> de {su.unit.parentKey}</span>}
                </td>
                <td className="whitespace-nowrap">
                  <span className="inline-flex items-center gap-1.5">
                    <Swatch color={projectColor(m.sprint.projectKey)} />
                    {m.sprint.name}
                  </span>
                </td>
                <td className="whitespace-nowrap">
                  {JOIN_LABEL[su.join]}
                  {su.join === 'agregada' && <span className="text-muted"> ({formatDate(new Date(su.joinedAt).toISOString())})</span>}
                </td>
                <td className="whitespace-nowrap">
                  <CategoryTag c={su.categoryAtRef} />
                </td>
              </tr>
            ))}
            {scope.length === 0 && (
              <tr>
                <td colSpan={5} className="text-center text-ink-2">
                  No tiene actividades en los sprints elegidos con los filtros actuales.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </TableScroll>

      {removed.length > 0 && (
        <div className="mt-4">
          <h4 className="mb-2 text-xs font-semibold text-ink">Retiradas o trasladadas durante el sprint</h4>
          <TableScroll>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Actividad</th>
                  <th>Sprint</th>
                  <th>Salió</th>
                  <th>Pasó a</th>
                  <th>Estado actual</th>
                </tr>
              </thead>
              <tbody>
                {removed.map(({ r, m }) => (
                  <tr key={`${m.sprint.id}-${r.unit.key}`}>
                    <td className="min-w-[18rem]">
                      <IssueLink model={model} issueKey={r.unit.key} /> <span className="text-ink-2">{r.unit.summary}</span>
                    </td>
                    <td className="whitespace-nowrap">{m.sprint.name}</td>
                    <td className="whitespace-nowrap">{r.leftAt ? formatDateTime(new Date(r.leftAt).toISOString()) : '—'}</td>
                    <td>{r.movedTo.map((id) => model.sprintById.get(id)?.name ?? `#${id}`).join(', ') || 'Backlog'}</td>
                    <td>
                      <CategoryTag c={r.unit.category} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        </div>
      )}
    </div>
  );
}
