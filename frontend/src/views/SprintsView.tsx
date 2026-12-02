import { useMemo, useState } from 'react';
import { PercentBars, StatusDonut, StatusStackedBars } from '../components/charts';
import { CombinedSprintPicker, useCombinedSprints } from '../components/CombinedSprintPicker';
import { FilterBar } from '../components/FilterBar';
import { IssueLink } from '../components/IssueLink';
import { Badge, Card, Kpi, Notice, ProgressBar, Swatch, TableScroll } from '../components/ui';
import { useFilters } from '../data';
import { CATEGORY_LABEL, visibleCategories, type AnyCategory } from '../domain/categories';
import { formatDate, formatDateTime } from '../domain/dates';
import { unitMatches } from '../domain/filters';
import type { Model, SprintInfo } from '../domain/model';
import {
  combineSprintMetrics,
  projectSprintSummaries,
  sprintMetrics,
  type SprintMetrics,
  type SprintUnit,
} from '../domain/sprints';
import { fmtInt, fmtPct, plural } from '../format';
import { CATEGORY_COLOR, projectColor } from '../theme';

export const STATE_LABEL: Record<SprintInfo['state'], string> = { active: 'Activo', closed: 'Cerrado', future: 'Futuro' };
export const JOIN_LABEL: Record<SprintUnit['join'], string> = {
  comprometida: 'Comprometida al inicio',
  arrastrada: 'Arrastrada del sprint anterior',
  agregada: 'Agregada después del inicio',
};

/** Con ambos proyectos se antepone el proyecto, salvo que el nombre del sprint ya lo lleve (p. ej. "SGCC Sprint 3"). */
const sprintLabel = (s: SprintInfo, both: boolean) =>
  both && !s.name.toLowerCase().startsWith(s.projectLabel.toLowerCase()) ? `${s.projectLabel} · ${s.name}` : s.name;

/** Sprints recientes que muestran los gráficos antes de pulsar "Ver todos". */
const RECENT_SPRINTS = 8;
/** KPIs «avance promedio de sprints cerrados» ocultos a petición; cambiar a true para mostrarlos. */
const SHOW_CLOSED_AVG_KPIS = false;

export function SprintsView({ model }: { model: Model }) {
  const { filters, params, setParams } = useFilters();
  const both = !filters.project;

  const metrics = useMemo(() => {
    const include = (u: Parameters<typeof unitMatches>[0]) => unitMatches(u, filters, ['category']);
    return model.sprints
      .filter((s) => !filters.project || s.projectKey === filters.project)
      .map((s) => sprintMetrics(model, s, include));
  }, [model, filters]);

  const executed = metrics.filter((m) => m.sprint.state !== 'future');
  const categories = visibleCategories(executed.map((m) => m.counts), model.config);
  const summaries = projectSprintSummaries(model, metrics).filter((s) => !filters.project || s.projectKey === filters.project);

  // Un detalle por proyecto (o solo el del proyecto filtrado). Por defecto, su
  // sprint activo; si no tiene, el último iniciado; si tampoco, el primero futuro.
  const detailProjects = model.projects.filter((p) => !filters.project || p.key === filters.project);
  const details = detailProjects.flatMap((p) => {
    const own = metrics.filter((m) => m.sprint.projectKey === p.key);
    const chosen = own.find((m) => m.sprint.id === Number(params.get(`detalle_${p.key}`)));
    const m =
      chosen ??
      own.find((x) => x.sprint.state === 'active') ??
      own.filter((x) => x.sprint.state !== 'future').at(-1) ??
      own.find((x) => x.sprint.state === 'future');
    return m ? [{ projectKey: p.key, m, options: own }] : [];
  });
  const selectedIds = new Set(details.map((d) => d.m.sprint.id));
  const select = (id: number) => {
    const sprint = model.sprintById.get(id);
    if (!sprint) return;
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        n.set(`detalle_${sprint.projectKey}`, String(id));
        return n;
      },
      { replace: true },
    );
  };

  const [allSprints, setAllSprints] = useState(false);
  const chartRows = executed.slice().reverse().slice(0, allSprints ? undefined : RECENT_SPRINTS);
  const moreToggle =
    executed.length > RECENT_SPRINTS ? (
      <button type="button" onClick={() => setAllSprints((v) => !v)} className="text-xs text-accent hover:underline">
        {allSprints ? `Ver solo los ${RECENT_SPRINTS} más recientes` : `Ver todos (${executed.length})`}
      </button>
    ) : null;

  return (
    <div className="space-y-4">
      <FilterBar model={model} hide={['category']} />

      {!model.history && (
        <Notice tone="warn">
          No se pudo leer el historial de Jira{model.historyInfo.error ? ` (${model.historyInfo.error})` : ''}. Las cifras de
          sprints cerrados son aproximadas: se usa el sprint actual de cada actividad y no se distinguen las retiradas; el
          estado al cierre solo se conoce si no cambió después.
        </Notice>
      )}

      {SHOW_CLOSED_AVG_KPIS && (
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {summaries.map((s) => (
          <Kpi
            key={s.projectKey}
            swatch={projectColor(s.projectKey)}
            label={`${s.label}: avance promedio de sprints cerrados`}
            value={fmtPct(s.avgPct)}
            hint={`${plural(s.closedSprints, 'sprint cerrado', 'sprints cerrados')} · agregado ${fmtPct(s.pooledPct)}`}
          />
        ))}
      </div>
      )}

      {both && model.projects.length > 1 && <CombinedSprints model={model} metrics={metrics} />}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card title="Estado de las actividades por sprint" subtitle="Al cierre en sprints cerrados; estado actual en el sprint activo." actions={moreToggle}>
          {chartRows.length ? (
            <StatusStackedBars
              labelWidth={both ? 170 : 130}
              categories={categories}
              rows={chartRows.map((m) => ({ id: String(m.sprint.id), label: sprintLabel(m.sprint, both), counts: m.counts }))}
            />
          ) : (
            <p className="text-sm text-ink-2">No hay sprints iniciados en la selección.</p>
          )}
        </Card>
        <Card
          title={both ? 'Cumplimiento por sprint: SGCC frente a Prototipo' : 'Cumplimiento por sprint'}
          subtitle="Avance = completadas / alcance del sprint. El color identifica el proyecto."
          actions={moreToggle}
        >
          {both && (
            <ul className="mb-3 flex gap-4 text-xs text-ink-2">
              {model.projects.map((p) => (
                <li key={p.key} className="flex items-center gap-1.5">
                  <Swatch color={projectColor(p.key)} /> {p.label}
                </li>
              ))}
            </ul>
          )}
          <PercentBars
            labelWidth={both ? 170 : 130}
            rows={chartRows.map((m) => ({
              id: String(m.sprint.id),
              label: sprintLabel(m.sprint, both),
              value: m.pct,
              color: projectColor(m.sprint.projectKey),
              detail: `${m.completed} de ${m.total}`,
            }))}
          />
        </Card>
      </div>

      <Card title="Comparativo de sprints" subtitle="Selecciona un sprint para ver sus actividades abajo.">
        <TableScroll>
          <table className="data-table">
            <thead>
              <tr>
                <th>Sprint</th>
                <th>Proyecto</th>
                <th>Estado</th>
                <th>Inicio</th>
                <th>Fin</th>
                <th className="num" title="Comprometidas al inicio">Comprom.</th>
                <th className="num" title="Arrastradas del sprint anterior">Arrastr.</th>
                <th className="num" title="Agregadas después del inicio">Agreg.</th>
                <th className="num" title="Retiradas o trasladadas durante el sprint">Retir.</th>
                <th className="num">Alcance</th>
                {categories.map((c) => (
                  <th key={c} className="num">
                    {CATEGORY_LABEL[c]}
                  </th>
                ))}
                <th className="num">Avance</th>
                <th className="num" title="Completadas de lo comprometido (comprometidas + arrastradas)">Cumpl. compromiso</th>
              </tr>
            </thead>
            <tbody>
              {metrics
                .slice()
                .reverse()
                .map((m) => (
                  <tr
                    key={m.sprint.id}
                    onClick={() => select(m.sprint.id)}
                    className={`cursor-pointer ${selectedIds.has(m.sprint.id) ? 'bg-surface-2' : ''}`}
                  >
                    <td className="whitespace-nowrap">
                      <button type="button" className="text-left text-accent hover:underline" onClick={() => select(m.sprint.id)}>
                        {m.sprint.name}
                      </button>
                    </td>
                    <td>
                      <span className="flex items-center gap-1.5">
                        <Swatch color={projectColor(m.sprint.projectKey)} />
                        {m.sprint.projectLabel}
                      </span>
                    </td>
                    <td>{STATE_LABEL[m.sprint.state]}</td>
                    <td className="whitespace-nowrap">{formatDate(m.sprint.startDate)}</td>
                    <td className="whitespace-nowrap">{formatDate(m.sprint.completeDate ?? m.sprint.endDate)}</td>
                    <td className="num">{fmtInt(m.committed)}</td>
                    <td className="num">{fmtInt(m.carried)}</td>
                    <td className="num">{fmtInt(m.added)}</td>
                    <td className="num">{m.mode === 'historial' ? fmtInt(m.removed.length) : '—'}</td>
                    <td className="num">{fmtInt(m.total)}</td>
                    {categories.map((c) => (
                      <td key={c} className="num">
                        {fmtInt(m.counts[c])}
                      </td>
                    ))}
                    <td className="num font-medium">{m.mode === 'planificado' ? '—' : fmtPct(m.pct)}</td>
                    <td className="num">{m.mode === 'planificado' ? '—' : fmtPct(m.commitmentPct)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </TableScroll>
      </Card>

      {details.map((d) => (
        <SprintDetail key={d.projectKey} model={model} m={d.m} options={d.options} onSelect={select} />
      ))}
    </div>
  );
}

/** Estadísticas de ambos proyectos sumadas, eligiendo un sprint de cada uno. */
function CombinedSprints({ model, metrics }: { model: Model; metrics: SprintMetrics[] }) {
  const picker = useCombinedSprints(model);
  const parts = picker.choices.flatMap(({ sprint }) => metrics.filter((m) => m.sprint.id === sprint?.id));
  const c = combineSprintMetrics(parts);
  const categories = visibleCategories([c.counts], model.config);
  const anyStarted = parts.some((m) => m.mode !== 'planificado');

  return (
    <Card
      title="Sprints combinados"
      subtitle="Suma las actividades de un sprint de cada proyecto como si fueran un solo sprint. Respeta los filtros de persona y épico."
    >
      <div className="mb-4">
        <CombinedSprintPicker model={model} {...picker} />
      </div>

      {parts.length === 0 ? (
        <p className="text-sm text-ink-2">Elige al menos un sprint.</p>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            <Kpi label="Comprometidas al inicio" value={fmtInt(c.committed)} />
            <Kpi label="Arrastradas" value={fmtInt(c.carried)} hint="del sprint anterior" />
            <Kpi label="Agregadas después" value={fmtInt(c.added)} />
            <Kpi label="Retiradas / trasladadas" value={c.removedKnown ? fmtInt(c.removed) : '—'} hint="no cuentan en el alcance" />
            <Kpi label="Completadas" value={fmtInt(c.completed)} hint={`de ${fmtInt(c.total)} en el alcance`} />
            <Kpi label="Avance combinado" value={anyStarted ? fmtPct(c.pct) : '—'} />
            <Kpi label="Cumplimiento del compromiso" value={anyStarted ? fmtPct(c.commitmentPct) : '—'} />
          </div>

          {parts.some((m) => m.mode === 'planificado') && anyStarted && (
            <div className="mb-3">
              <Notice>Los sprints futuros suman su alcance, pero no cuentan en el avance ni en el cumplimiento.</Notice>
            </div>
          )}

          {/* La dona arriba y la tabla a todo el ancho: lado a lado la tabla necesitaba scroll horizontal. */}
          <div className="grid grid-cols-1 gap-4">
            <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-2">
              <StatusDonut counts={c.counts} categories={categories} />
              <ul className="space-y-4">
                {[...parts.map((m) => ({ key: String(m.sprint.id), label: sprintLabel(m.sprint, true), color: projectColor(m.sprint.projectKey), pct: m.mode === 'planificado' ? null : m.pct, done: m.completed, total: m.total })),
                  ...(parts.length > 1 ? [{ key: 'all', label: 'Combinado', color: 'var(--cat-completada)', pct: anyStarted ? c.pct : null, done: c.completed, total: c.total }] : []),
                ].map((r) => (
                  <li key={r.key}>
                    <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
                      <span className={`flex items-center gap-2 text-ink ${r.key === 'all' ? 'font-semibold' : ''}`}>
                        <Swatch color={r.color} />
                        {r.label}
                      </span>
                      <span>
                        <span className="text-lg font-semibold text-ink">{r.pct === null ? '—' : fmtPct(r.pct)}</span>{' '}
                        <span className="text-xs text-ink-2">
                          {fmtInt(r.done)} de {fmtInt(r.total)}
                        </span>
                      </span>
                    </div>
                    <ProgressBar value={r.pct} label={`Avance de ${r.label}`} color={r.color} />
                  </li>
                ))}
              </ul>
            </div>
            <TableScroll>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Proyecto</th>
                    <th>Sprint</th>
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
                  {parts.map((m) => (
                    <tr key={m.sprint.id}>
                      <td>
                        <span className="flex items-center gap-1.5">
                          <Swatch color={projectColor(m.sprint.projectKey)} />
                          {m.sprint.projectLabel}
                        </span>
                      </td>
                      <td className="whitespace-nowrap">
                        {m.sprint.name} <span className="text-muted">({STATE_LABEL[m.sprint.state].toLowerCase()})</span>
                      </td>
                      <td className="num">{fmtInt(m.committed)}</td>
                      <td className="num">{fmtInt(m.carried)}</td>
                      <td className="num">{fmtInt(m.added)}</td>
                      <td className="num">{m.mode === 'historial' ? fmtInt(m.removed.length) : '—'}</td>
                      <td className="num">{fmtInt(m.total)}</td>
                      <td className="num">{fmtInt(m.completed)}</td>
                      <td className="num">{m.mode === 'planificado' ? '—' : fmtPct(m.pct)}</td>
                      <td className="num">{m.mode === 'planificado' ? '—' : fmtPct(m.commitmentPct)}</td>
                    </tr>
                  ))}
                  {parts.length > 1 && (
                    <tr className="font-medium">
                      <td colSpan={2}>Combinado</td>
                      <td className="num">{fmtInt(c.committed)}</td>
                      <td className="num">{fmtInt(c.carried)}</td>
                      <td className="num">{fmtInt(c.added)}</td>
                      <td className="num">{c.removedKnown ? fmtInt(c.removed) : '—'}</td>
                      <td className="num">{fmtInt(c.total)}</td>
                      <td className="num">{fmtInt(c.completed)}</td>
                      <td className="num">{anyStarted ? fmtPct(c.pct) : '—'}</td>
                      <td className="num">{anyStarted ? fmtPct(c.commitmentPct) : '—'}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </TableScroll>
          </div>
        </>
      )}
    </Card>
  );
}

function SprintDetail({
  model,
  m,
  options,
  onSelect,
}: {
  model: Model;
  m: SprintMetrics;
  options: SprintMetrics[];
  onSelect: (id: number) => void;
}) {
  const s = m.sprint;
  // Arrastradas: venían pendientes de un sprint anterior cerrado (entraran al
  // iniciar este sprint o al cerrarse el anterior).
  const carried = m.scope
    .filter((su) => su.carriedFrom !== null)
    .sort((a, b) => a.unit.key.localeCompare(b.unit.key, undefined, { numeric: true }));
  const missingReason = carried.filter((su) => !su.unit.nonComplianceReason).length;
  const groups: [string, SprintMetrics[]][] = [
    ['Activo', options.filter((o) => o.sprint.state === 'active')],
    ['Futuros', options.filter((o) => o.sprint.state === 'future')],
    ['Cerrados', options.filter((o) => o.sprint.state === 'closed').reverse()],
  ];
  const picker = (
    <label className="flex items-center gap-2 text-xs text-ink-2">
      Sprint
      <select
        className="rounded-md border border-line bg-surface px-2 py-1 text-sm text-ink"
        value={s.id}
        onChange={(e) => onSelect(Number(e.target.value))}
      >
        {groups
          .filter(([, l]) => l.length > 0)
          .map(([g, l]) => (
            <optgroup key={g} label={g}>
              {l.map((o) => (
                <option key={o.sprint.id} value={o.sprint.id}>
                  {o.sprint.name}
                </option>
              ))}
            </optgroup>
          ))}
      </select>
    </label>
  );
  const refLabel = m.mode === 'planificado' ? 'Estado actual' : s.state === 'closed' ? 'Estado al cierre' : 'Estado actual';
  const order: SprintUnit['join'][] = ['comprometida', 'arrastrada', 'agregada'];
  const scope = m.scope.slice().sort((a, b) => order.indexOf(a.join) - order.indexOf(b.join) || a.unit.key.localeCompare(b.unit.key, undefined, { numeric: true }));

  return (
    <Card
      title={
        <span className="flex flex-wrap items-center gap-2">
          <Swatch color={projectColor(s.projectKey)} />
          {s.projectLabel} · {s.name}
          <Badge>{STATE_LABEL[s.state]}</Badge>
          {m.mode === 'aproximado' && <Badge tone="warn">Sin historial: aproximado</Badge>}
        </span>
      }
      subtitle={`${formatDateTime(s.startDate)} → ${formatDateTime(s.completeDate ?? s.endDate)}${s.goal ? ` · Objetivo: ${s.goal}` : ''}`}
      actions={picker}
    >
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        <Kpi label="Comprometidas al inicio" value={fmtInt(m.committed)} />
        <Kpi label="Arrastradas" value={fmtInt(m.carried)} hint="del sprint anterior" />
        <Kpi label="Agregadas después" value={fmtInt(m.added)} />
        <Kpi label="Retiradas / trasladadas" value={m.mode === 'historial' ? fmtInt(m.removed.length) : '—'} hint="no cuentan en el alcance" />
        <Kpi label="Completadas" value={fmtInt(m.completed)} hint={`de ${fmtInt(m.total)} en el alcance`} />
        <Kpi label="Avance del sprint" value={m.mode === 'planificado' ? '—' : fmtPct(m.pct)} />
        <Kpi label="Cumplimiento del compromiso" value={m.mode === 'planificado' ? '—' : fmtPct(m.commitmentPct)} />
      </div>

      {m.alreadyDone.length > 0 && (
        <div className="mb-3">
          <Notice>
            {plural(m.alreadyDone.length, 'actividad ya estaba completada', 'actividades ya estaban completadas')} al entrar
            al sprint y no se cuentan: {m.alreadyDone.map((u) => u.key).join(', ')}.
          </Notice>
        </div>
      )}

      {carried.length > 0 && (
        <div className="mb-4">
          <h3 className="mb-1 text-xs font-semibold text-ink">
            Arrastradas de sprints anteriores ({fmtInt(carried.length)})
          </h3>
          <p className="mb-2 text-xs text-ink-2">
            No se completaron en su sprint y pasaron a este. La razón viene del campo «Razón de no cumplimiento» de Jira.
          </p>
          <TableScroll>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Actividad</th>
                  <th>Viene de</th>
                  <th>Responsable</th>
                  <th>{refLabel}</th>
                  <th>Razón de no cumplimiento</th>
                </tr>
              </thead>
              <tbody>
                {carried.map((su) => (
                  <tr key={su.unit.key}>
                    <td className="min-w-[16rem]">
                      <IssueLink model={model} issueKey={su.unit.key} /> <span className="text-ink-2">{su.unit.summary}</span>
                    </td>
                    <td className="whitespace-nowrap">{model.sprintById.get(su.carriedFrom!)?.name ?? `#${su.carriedFrom}`}</td>
                    <td className="whitespace-nowrap">{su.unit.assignee?.displayName ?? <span className="text-muted">Sin asignar</span>}</td>
                    <td className="whitespace-nowrap">
                      <CategoryTag c={su.categoryAtRef} />
                    </td>
                    <td className="min-w-[16rem] whitespace-pre-line">
                      {su.unit.nonComplianceReason ?? <Badge tone="warn">Sin registrar</Badge>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
          {missingReason > 0 && (
            <div className="mt-2">
              <Notice tone="warn">
                {plural(missingReason, 'actividad arrastrada no tiene', 'actividades arrastradas no tienen')} razón de no
                cumplimiento en Jira.
              </Notice>
            </div>
          )}
        </div>
      )}

      <h3 className="mb-2 text-xs font-semibold text-ink">Todas las actividades del sprint ({fmtInt(scope.length)})</h3>
      <TableScroll>
        <table className="data-table">
          <thead>
            <tr>
              <th>Actividad</th>
              <th>Responsable</th>
              <th>Ingreso</th>
              <th>{refLabel}</th>
            </tr>
          </thead>
          <tbody>
            {scope.map((su) => (
              <tr key={su.unit.key}>
                <td className="min-w-[18rem]">
                  <IssueLink model={model} issueKey={su.unit.key} /> <span className="text-ink-2">{su.unit.summary}</span>
                </td>
                <td className="whitespace-nowrap">{su.unit.assignee?.displayName ?? <span className="text-muted">Sin asignar</span>}</td>
                <td className="whitespace-nowrap">
                  {JOIN_LABEL[su.join]}
                  {su.join === 'arrastrada' && su.carriedFrom && (
                    <span className="text-muted"> ({model.sprintById.get(su.carriedFrom)?.name})</span>
                  )}
                  {su.join === 'agregada' && <span className="text-muted"> ({formatDate(new Date(su.joinedAt).toISOString())})</span>}
                </td>
                <td className="whitespace-nowrap">
                  <CategoryTag c={su.categoryAtRef} />
                </td>
              </tr>
            ))}
            {scope.length === 0 && (
              <tr>
                <td colSpan={4} className="text-center text-ink-2">
                  No hay actividades en este sprint con los filtros actuales.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </TableScroll>

      {m.removed.length > 0 && (
        <div className="mt-4">
          <h3 className="mb-2 text-xs font-semibold text-ink">Retiradas o trasladadas durante el sprint</h3>
          <TableScroll>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Actividad</th>
                  <th>Salió</th>
                  <th>Pasó a</th>
                  <th>Estado actual</th>
                  <th>Razón de no cumplimiento</th>
                </tr>
              </thead>
              <tbody>
                {m.removed.map((r) => (
                  <tr key={r.unit.key}>
                    <td className="min-w-[18rem]">
                      <IssueLink model={model} issueKey={r.unit.key} /> <span className="text-ink-2">{r.unit.summary}</span>
                    </td>
                    <td className="whitespace-nowrap">{r.leftAt ? formatDateTime(new Date(r.leftAt).toISOString()) : '—'}</td>
                    <td>{r.movedTo.map((id) => model.sprintById.get(id)?.name ?? `#${id}`).join(', ') || 'Backlog'}</td>
                    <td>
                      <CategoryTag c={r.unit.category} />
                    </td>
                    <td className="min-w-[14rem] whitespace-pre-line">
                      {r.unit.nonComplianceReason ?? <span className="text-muted">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        </div>
      )}
    </Card>
  );
}

export function CategoryTag({ c }: { c: AnyCategory }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <Swatch color={CATEGORY_COLOR[c]} />
      {CATEGORY_LABEL[c]}
    </span>
  );
}
