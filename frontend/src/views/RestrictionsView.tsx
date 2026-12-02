import { FilterBar } from '../components/FilterBar';
import { IssueLink } from '../components/IssueLink';
import { Badge, Card, Kpi, Notice, Swatch, TableScroll } from '../components/ui';
import { useFilters } from '../data';
import { CATEGORY_LABEL, visibleCategories, type UnitCategory } from '../domain/categories';
import { formatDate } from '../domain/dates';
import type { Model, Restriction } from '../domain/model';
import { daysOpen, filterRestrictions, isOpen, sortRestrictions, summarizeRestrictions } from '../domain/restrictions';
import { fmtInt, plural } from '../format';
import { CATEGORY_COLOR, projectColor } from '../theme';

/** Nombre del estado en Jira con el color de su categoría en el dashboard. */
function StatusTag({ name, category }: { name: string; category: UnitCategory }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap" title={CATEGORY_LABEL[category]}>
      <Swatch color={CATEGORY_COLOR[category]} />
      {name}
    </span>
  );
}

/**
 * Restricciones, en dos grupos que no se mezclan:
 * - por actividades externas: incidencias de tipo «Restricción» (no son UE);
 * - por secuencia de actividades: HU/tareas que bloquean a otras con «bloquea»
 *   (siguen contando en el avance como cualquier actividad).
 */
export function RestrictionsView({ model }: { model: Model }) {
  const { filters } = useFilters();
  const list = sortRestrictions(filterRestrictions(model, filters));
  const summary = summarizeRestrictions(list);
  const categories = visibleCategories([summary.counts], model.config).filter((c) => c !== 'COMPLETADA');
  const label = new Map(model.projects.map((p) => [p.key, p.label]));
  const today = new Date(model.generatedAt).toISOString().slice(0, 10);
  const types = model.config.restrictionIssueTypes ?? [];
  const filtered = list.length !== model.restrictions.length;
  const byKind = (k: Restriction['kind']) => list.filter((r) => r.kind === k);
  const external = byKind('tipo');
  const sequence = byKind('bloqueo');
  const openOf = (l: Restriction[]) => l.filter(isOpen).length;

  return (
    <div className="space-y-4">
      {/* Las restricciones son externas: no se filtran por persona. */}
      <FilterBar model={model} hide={['person']} />

      {model.restrictions.length === 0 ? (
        <Card title="Sin restricciones registradas">
          <div className="space-y-2 text-sm text-ink-2">
            <p>Todavía no hay restricciones registradas en Jira para los proyectos del dashboard.</p>
            <p>Hay dos formas de registrarlas:</p>
            <ol className="list-decimal space-y-1 pl-5">
              <li>
                <strong className="text-ink">{KIND_LABEL.tipo}:</strong> en la historia o tarea bloqueada, crea una subtarea de
                tipo <strong className="text-ink">«{types[0] ?? 'Restricciones'}»</strong> describiendo qué se espera y de
                quién. Indica con una etiqueta quién debe levantarla.
              </li>
              <li>
                <strong className="text-ink">{KIND_LABEL.bloqueo}:</strong> vincula la HU o tarea que debe terminarse primero con
                la que espera, usando el vínculo <strong className="text-ink">«bloquea»</strong> (<em>blocks</em>).
              </li>
            </ol>
          </div>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Kpi
              label={KIND_LABEL.tipo}
              value={fmtInt(openOf(external))}
              hint={`abiertas de ${fmtInt(external.length)}`}
            />
            <Kpi
              label={KIND_LABEL.bloqueo}
              value={fmtInt(openOf(sequence))}
              hint={`abiertas de ${fmtInt(sequence.length)}`}
            />
            <Kpi label="Total abiertas" value={fmtInt(summary.open)} hint={filtered ? `de ${fmtInt(model.restrictions.length)} en total` : 'sin resolver'} />
            <Kpi label="Resueltas" value={fmtInt(summary.resolved)} swatch={CATEGORY_COLOR.COMPLETADA} />
            {categories.map((c) => (
              <Kpi key={c} label={CATEGORY_LABEL[c]} value={fmtInt(summary.counts[c])} swatch={CATEGORY_COLOR[c]} />
            ))}
          </div>

          <RestrictionTable
            model={model}
            kind="tipo"
            list={external}
            label={label}
            today={today}
            subtitle={`Impedimentos ajenos al equipo, registrados en Jira como ${types.map((t) => `«${t}»`).join(' o ') || 'restricciones'}. No cuentan en el avance, en los sprints ni en la carga de las personas.`}
          />
          {external.some((r) => r.restricts.length === 0) && (
            <Notice tone="warn">
              {plural(external.filter((r) => r.restricts.length === 0).length, 'restricción externa no indica', 'restricciones externas no indican')}{' '}
              a qué afecta. Conviene crearlas como subtarea de la historia o tarea bloqueada, o vincularlas con «bloquea».
            </Notice>
          )}

          <RestrictionTable
            model={model}
            kind="bloqueo"
            list={sequence}
            label={label}
            today={today}
            subtitle="HU o tareas del equipo que deben terminarse antes que otras (vínculo «bloquea» en Jira). Siguen contando en el avance como cualquier actividad; las levanta su responsable."
          />
        </>
      )}
    </div>
  );
}

export const KIND_LABEL: Record<Restriction['kind'], string> = {
  tipo: 'Por actividades externas',
  bloqueo: 'Por secuencia de actividades',
};

function RestrictionTable({
  model,
  kind,
  list,
  label,
  today,
  subtitle,
}: {
  model: Model;
  kind: Restriction['kind'];
  list: Restriction[];
  label: Map<string, string>;
  today: string;
  subtitle: string;
}) {
  const ext = kind === 'tipo';
  return (
    <Card title={`Restricciones ${KIND_LABEL[kind].toLowerCase()} (${fmtInt(list.length)})`} subtitle={subtitle}>
      <TableScroll>
        <table className="data-table">
          <thead>
            <tr>
              <th>{ext ? 'Restricción' : 'Actividad que bloquea'}</th>
              <th>Proyecto</th>
              <th>Estado</th>
              <th>{ext ? 'Restringe a' : 'Bloquea a'}</th>
              <th>Épico</th>
              <th>{ext ? 'Encargado de levantarla' : 'Responsable'}</th>
              <th>Creada</th>
              <th className="num">Días abierta</th>
              <th>Vencimiento</th>
            </tr>
          </thead>
          <tbody>
            {list.map((r) => (
              <RestrictionRow key={r.key} model={model} r={r} projectLabel={label.get(r.projectKey) ?? r.projectKey} today={today} />
            ))}
            {list.length === 0 && (
              <tr>
                <td colSpan={9} className="text-center text-ink-2">
                  No hay restricciones {KIND_LABEL[kind].toLowerCase()} con los filtros actuales.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </TableScroll>
      <p className="mt-2 text-xs text-muted">Primero las abiertas, de la más antigua a la más reciente. Días abierta: hasta hoy si sigue abierta, o hasta su resolución.</p>
    </Card>
  );
}

/** Nombre de la persona para una etiqueta de encargado (config `restrictionOwnerLabels`), sin distinguir mayúsculas. */
function ownerName(model: Model, label: string): string {
  const map = model.config.restrictionOwnerLabels ?? {};
  const key = Object.keys(map).find((k) => k.toLowerCase() === label.toLowerCase());
  return key ? map[key] : label.replace(/_/g, ' ');
}

function RestrictionRow({ model, r, projectLabel, today }: { model: Model; r: Restriction; projectLabel: string; today: string }) {
  const days = daysOpen(r, model.generatedAt);
  const open = isOpen(r);
  const overdue = open && r.dueDate !== null && r.dueDate < today;
  return (
    <tr>
      <td className="min-w-[16rem]">
        <IssueLink model={model} issueKey={r.key} /> <span className="text-ink-2">{r.summary}</span>
        {r.kind === 'bloqueo' && r.typeName && <div className="text-xs text-muted">{r.typeName}</div>}
      </td>
      <td className="whitespace-nowrap">
        <span className="inline-flex items-center gap-1.5">
          <Swatch color={projectColor(r.projectKey)} />
          {projectLabel}
        </span>
      </td>
      <td>
        <StatusTag name={r.statusName} category={r.category} />
      </td>
      <td className="min-w-[18rem]">
        {r.restricts.length === 0 ? (
          <span className="text-muted">Sin indicar</span>
        ) : (
          <ul className="space-y-1">
            {r.restricts.map((t) => (
              <li key={t.key}>
                <IssueLink model={model} issueKey={t.key} />{' '}
                {t.summary !== null ? <span className="text-ink-2">{t.summary}</span> : <span className="text-muted">(fuera del dashboard)</span>}
                <div className="text-xs text-muted">
                  {[t.typeName, t.via === 'vinculo' ? 'vínculo «bloquea»' : null].filter(Boolean).join(' · ')}
                  {t.statusName !== null && t.category !== null && (
                    <>
                      {t.typeName || t.via === 'vinculo' ? ' · ' : ''}
                      <StatusTag name={t.statusName} category={t.category} />
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </td>
      <td className="whitespace-nowrap">
        {r.epicKeys.length === 0 ? (
          <span className="text-muted">Sin épico</span>
        ) : (
          r.epicKeys.map((k) => (
            <div key={k} title={model.epicByKey.get(k)?.summary}>
              <IssueLink model={model} issueKey={k} />
            </div>
          ))
        )}
      </td>
      <td className="whitespace-nowrap">
        {r.kind === 'bloqueo' ? (
          // HU que bloquea: la levanta quien la tiene asignada.
          r.assignee ? <span title="Responsable de la HU">{r.assignee.displayName}</span> : <span className="text-muted">Sin asignar</span>
        ) : r.labels.length === 0 ? (
          <span className="text-muted">Sin etiqueta</span>
        ) : (
          r.labels.map((l) => <div key={l} title={`Etiqueta «${l}»`}>{ownerName(model, l)}</div>)
        )}
      </td>
      <td className="whitespace-nowrap">{formatDate(new Date(r.created).toISOString())}</td>
      <td className="num">{days === null ? '—' : fmtInt(days)}</td>
      <td className="whitespace-nowrap">
        {formatDate(r.dueDate)} {overdue && <Badge tone="warn">Vencida</Badge>}
      </td>
    </tr>
  );
}
