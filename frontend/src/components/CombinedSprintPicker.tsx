import { useFilters } from '../data';
import type { Model, ProjectInfo, SprintInfo } from '../domain/model';
import { defaultSprintId } from '../domain/sprints';
import { projectColor } from '../theme';
import { Swatch } from './ui';

/** Parámetro de URL con el sprint elegido de cada proyecto en las vistas combinadas ('0' = no incluir). */
const combinedParam = (projectKey: string) => `combinado-${projectKey}`;

export interface CombinedChoice {
  project: ProjectInfo;
  sprint: SprintInfo | null;
}

/**
 * Sprint elegido de cada proyecto para las vistas combinadas. Vive en la URL, así que
 * Sprints y Personas comparten la misma selección. Por defecto, el sprint activo.
 */
export function useCombinedSprints(model: Model) {
  const { params, setParams } = useFilters();
  const choices: CombinedChoice[] = model.projects.map((project) => {
    const raw = params.get(combinedParam(project.key));
    const id = raw === null ? defaultSprintId(model.sprints, project.key) : Number(raw) || null;
    const sprint = id !== null ? model.sprintById.get(id) : undefined;
    return { project, sprint: sprint && sprint.projectKey === project.key ? sprint : null };
  });
  const choose = (projectKey: string, id: number | null) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        n.set(combinedParam(projectKey), String(id ?? 0));
        return n;
      },
      { replace: true },
    );
  return { choices, choose };
}

export function CombinedSprintPicker({ model, choices, choose }: { model: Model } & ReturnType<typeof useCombinedSprints>) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {choices.map(({ project, sprint }) => (
        <label key={project.key} className="flex min-w-0 flex-col gap-1 text-[11px] font-medium uppercase tracking-wide text-muted">
          <span className="flex items-center gap-1.5">
            <Swatch color={projectColor(project.key)} /> Sprint de {project.label}
          </span>
          <select className="control" value={sprint?.id ?? 0} onChange={(e) => choose(project.key, Number(e.target.value) || null)}>
            <option value={0}>No incluir</option>
            {model.sprints
              .filter((s) => s.projectKey === project.key)
              .slice()
              .reverse()
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.state === 'active' ? ' (activo)' : s.state === 'future' ? ' (futuro)' : ''}
                </option>
              ))}
          </select>
        </label>
      ))}
    </div>
  );
}
