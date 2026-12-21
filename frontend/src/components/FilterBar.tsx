import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { CATEGORY_LABEL, CATEGORY_ORDER, type UnitCategory } from '../domain/categories';
import { clearFilterParams, NONE, UNASSIGNED, type Filters } from '../domain/filters';
import type { Model } from '../domain/model';
import { useFilters } from '../data';

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-[11px] font-medium uppercase tracking-wide text-muted">
      {label}
      {children}
    </label>
  );
}

/**
 * Una fila de filtros sobre el contenido; todo lo de abajo responde a ellos.
 * `extra` agrega filtros propios de una vista; `extraParams` son sus parámetros
 * de URL, para que «Limpiar» también los quite.
 */
export function FilterBar({
  model,
  hide = [],
  extra,
  extraParams = [],
}: {
  model: Model;
  hide?: (keyof Filters)[];
  extra?: ReactNode;
  extraParams?: string[];
}) {
  const { filters, set, update, params, setParams } = useFilters();
  const projects = model.projects.filter((p) => !filters.project || p.key === filters.project);
  const active =
    (Object.keys(filters) as (keyof Filters)[]).some((k) => !hide.includes(k) && filters[k] !== null) ||
    extraParams.some((k) => params.has(k));
  const clear = () =>
    setParams(
      (p) => {
        const n = clearFilterParams(p);
        extraParams.forEach((k) => n.delete(k));
        return n;
      },
      { replace: true },
    );

  const categories = CATEGORY_ORDER.filter(
    (c) =>
      c !== 'SIN_HISTORIAL' &&
      (!(model.config.hideEmptyCategories as string[]).includes(c) || model.units.some((u) => u.category === c)) &&
      (c !== 'SIN_MAPEAR' || model.unmappedStatuses.length > 0),
  ) as UnitCategory[];

  return (
    <div className="grid grid-cols-2 gap-3 rounded-xl border border-line bg-surface p-3 sm:grid-cols-3 lg:grid-cols-[repeat(4,minmax(0,1fr))_auto] lg:items-end">
      {!hide.includes('project') && (
        <Field label="Proyecto">
          <select
            className="control"
            value={filters.project ?? ''}
            onChange={(e) => {
              const value = e.target.value || null;
              const patch: Partial<Filters> = { project: value };
              // El épico pertenece a un proyecto: se limpia si deja de aplicar.
              if (value && filters.epic && filters.epic !== NONE && model.epicByKey.get(filters.epic)?.projectKey !== value) patch.epic = null;
              update(patch);
            }}
          >
            <option value="">Todos los proyectos</option>
            {model.projects.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label === p.key ? p.label : `${p.label} (${p.key})`}
              </option>
            ))}
          </select>
        </Field>
      )}

      {!hide.includes('person') && (
        <Field label="Persona">
          <select className="control" value={filters.person ?? ''} onChange={(e) => set('person', e.target.value || null)}>
            <option value="">Todas</option>
            {/* Solo las personas cuyas actividades entran en las métricas. */}
            {model.metricsPeople.map((p) => (
              <option key={p.accountId} value={p.accountId}>
                {p.name}
                {p.role ? ` · ${p.role}` : ''}
              </option>
            ))}
            {model.countsUnassigned && <option value={UNASSIGNED}>Sin asignar</option>}
          </select>
        </Field>
      )}

      {!hide.includes('category') && (
        <Field label="Estado">
          <select
            className="control"
            value={filters.category ?? ''}
            onChange={(e) => set('category', (e.target.value || null) as UnitCategory | null)}
          >
            <option value="">Todos</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABEL[c]}
              </option>
            ))}
          </select>
        </Field>
      )}

      {!hide.includes('epic') && (
        <Field label="Épico">
          <select className="control" value={filters.epic ?? ''} onChange={(e) => set('epic', e.target.value || null)}>
            <option value="">Todos</option>
            <option value={NONE}>Sin épico</option>
            {projects.map((p) => (
              <optgroup key={p.key} label={p.label}>
                {model.epics
                  .filter((e) => e.projectKey === p.key)
                  .map((e) => (
                    <option key={e.key} value={e.key}>
                      {e.key} · {e.summary}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </Field>
      )}

      {extra}

      <button
        type="button"
        onClick={clear}
        disabled={!active}
        className="col-span-2 inline-flex items-center justify-center gap-1 rounded-lg border border-line px-3 py-1.5 text-xs text-ink-2 hover:bg-surface-2 disabled:opacity-40 sm:col-span-1 lg:self-end"
      >
        <X size={14} aria-hidden /> Limpiar
      </button>
    </div>
  );
}
