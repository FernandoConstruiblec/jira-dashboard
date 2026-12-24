# Dashboard de seguimiento: SGCC, Prototipo (CSE) y SGP

Consulta tres proyectos de Jira por API REST (SGCC, Prototipo y Sistema de Gestión de Propiedades) y muestra el avance del equipo en cinco vistas:

| Vista | Qué muestra |
|---|---|
| **Avance global** | Consolidado de los proyectos, con un filtro para ver uno solo. Avance del SGCC ponderado por duración de épicos frente al avance esperado a la fecha según el calendario de esos épicos, % de actividades completadas, distribución por estado, comparación entre proyectos, resumen por proyecto y tabla de épicos. |
| **Sprints** | Sprints de todos los proyectos: comprometidas, arrastradas, agregadas y retiradas; estados al cierre; avance y cumplimiento del compromiso; detalle por sprint. En la vista de todos los proyectos, *Sprints combinados* suma un sprint elegido de cada proyecto. |
| **Personas** | Carga y avance por responsable (Assignee), separados por proyecto, con la fila *Sin asignar*. Con *Ver: Sprints elegidos*, las mismas estadísticas y las actividades de cada persona sumando un sprint elegido de cada proyecto, con el estado al cierre. |
| **Restricciones** | Impedimentos externos registrados en Jira (tipo *Restricciones* o título que empieza por «Restricción»): abiertas y resueltas, a qué historia o tarea bloquean, épico, responsable, días abierta y vencimiento. Respeta los filtros de proyecto, estado y épico. |
| **Configuración** | Mapeo de estados, alcance, personas que cuentan en las métricas, tipos de restricción, avisos de calidad de datos y épicos sin duración. |

Los filtros (proyecto, persona, estado, épico) y los sprints elegidos viven en la URL, así que una vista filtrada se puede compartir con un enlace. No hay filtro general de sprint: los sprints se eligen en las vistas Sprints y Personas, que reconstruyen el alcance y el estado al cierre con el historial de Jira.

## Arquitectura

Es **un solo servicio**: un proceso NestJS sirve la API en `/api` y el dashboard compilado en el resto de rutas, en el mismo dominio. Se despliega en un único lugar, sin CORS ni URLs cruzadas.

```
backend/   NestJS. Único componente que habla con Jira. Descarga, normaliza y
           entrega un snapshot (GET /api/snapshot), con caché en memoria.
           En producción también sirve frontend/dist.
frontend/  React + Vite. Recibe el snapshot y calcula todo en el navegador con
           funciones puras (src/domain), probadas con Vitest.
```

El token de Jira nunca llega al navegador. No hay base de datos.

Endpoints de Jira que usa el backend:

- `POST /rest/api/3/search/jql`: incidencias de cada proyecto.
- `GET /rest/agile/1.0/board/{id}/sprint`: sprints de cada tablero.
- `GET /rest/api/3/project/{key}/statuses`: estados del flujo, para revisar el mapeo.
- `POST /rest/api/3/changelog/bulkfetch`: historial de estado y sprint. Atlassian lo marca como experimental; si falla, se usa `GET /rest/api/3/issue/{key}/changelog` y, si eso también falla, la vista de sprints pasa a modo aproximado y lo avisa.

## Puesta en marcha

Requisitos: Node 20 o superior. Todos los comandos se ejecutan en la raíz del repositorio.

```bash
cp backend/.env.example backend/.env   # completar JIRA_EMAIL y JIRA_API_TOKEN
npm run install:all
```

**Como en producción** (un solo proceso):

```bash
npm run build
npm start                    # http://localhost:3100  (dashboard y API)
```

**Desarrollo** (recarga en caliente; dos terminales):

```bash
npm run dev:api              # API en http://localhost:3100/api
npm run dev:web              # dashboard en http://localhost:5174 (redirige /api a la API)
```

El token se crea en <https://id.atlassian.com/manage-profile/security/api-tokens>. Conviene usar una cuenta de servicio con permiso de lectura sobre CSE, SGCC y SGP.

### Sin conexión a Jira

Si defines `JIRA_DUMP_DIR=./dumps/hoy`, cada descarga real se guarda en esa carpeta. Después puedes arrancar con `JIRA_FIXTURE_DIR=./dumps/hoy` y el backend sirve esos archivos sin consultar Jira, lo que sirve para reproducir un problema o desarrollar sin red. Las carpetas `fixtures/` y `dumps/` están en `.gitignore` porque contienen datos internos.

## Configuración (`backend/dashboard.config.json`)

Se relee en cada actualización de datos; no hace falta reiniciar.

| Clave | Uso |
|---|---|
| `projects[]` | Clave de Jira, etiqueta, tablero (`boardId`). `excludeEpics` deja fuera épicos y todo lo que cuelga de ellos (hoy, los 9 épicos IoT del Prototipo). `excludeSprintPattern` excluye sprints por nombre (hoy, `IoT`). `excludeLabels` deja fuera de todo el dashboard (conteos, avance real y esperado, sprints y restricciones) las incidencias con alguna de esas etiquetas y lo que cuelga de ellas (hoy, `no-se-hara` en SGCC). Una historia cuyas subtareas estén todas descartadas se cuenta como su propia UE. |
| `statusMap` | **ID de estado de Jira → categoría** (`POR_HACER`, `EN_CURSO`, `EN_REVISION`, `VALIDACION_TECNICA`, `COMPLETADA`). Un estado que no esté aquí aparece como *Estado sin mapear* y genera un aviso; nunca se asigna a una categoría por defecto. |
| `hideEmptyCategories` | Categorías que no se muestran mientras no tengan actividades. Validación técnica está aquí porque el equipo no usa ese estado. |
| `fields` | IDs de los campos Sprint y Fecha de inicio en este sitio de Jira. |
| `duration` | `businessDays` (lunes a viernes) o `calendarDays`, y los feriados a descontar como `{ "date": "AAAA-MM-DD", "name": "…" }`. Ya incluye los feriados nacionales de Ecuador 2026 y 2027 en la fecha en que se descansan (con traslados), más los días decretados (2-ene-2026 y 20-nov-2026). Fuente: calendario del Viceministerio de Turismo. Hay que agregar cada año los días que el Ejecutivo decrete. |
| `people[]` | Equipo: `accountId`, nombre, rol, `focus` (personas destacadas en la vista por persona) e `includeInMetrics` (sus actividades entran en los cálculos). Hoy lo tienen Fernando Nagua, Angel Pastaz y Juan Mateo Quisilema (que trabaja sobre todo en SGP); Pamela Calo (Scrum Master) no. |
| `includeUnassigned` | Si las actividades sin responsable entran en los cálculos (hoy, `true`). Solo aplica cuando alguna persona tiene `includeInMetrics`. |
| `restrictionIssueTypes` | Tipos de incidencia que son restricciones externas (hoy, `Restricciones` y `Restricción`; sin distinguir mayúsculas ni tildes). No son actividades y se listan en la vista Restricciones. Además, siempre cuenta como restricción una incidencia cuyo título empieza por «Restricción». |

Para obtener el ID de un estado nuevo: la pantalla **Configuración** lista todos los estados de cada flujo con su ID.

## Reglas de cálculo

**Unidad de ejecución (UE).** Es lo que se cuenta. Si una historia, tarea o error tiene subtareas, las UE son las subtareas y el padre no cuenta; si no tiene, la UE es la propia incidencia. Los épicos nunca son UE. Una subtarea hereda el épico y el sprint de su padre.

**Dos indicadores distintos, nunca intercambiables:**

- *% de actividades completadas* = UE completadas / UE totales.
- *Avance ponderado* = Σ peso de UE completadas / Σ peso de la selección × 100, con peso(UE) = duración del épico / nº de UE del épico. La duración sale de *Fecha de inicio* y *Fecha de vencimiento* del épico. Es una **ponderación provisional**, porque no hay estimaciones individuales.

*Avance esperado a la fecha* (solo SGCC, junto al avance ponderado) = Σ días transcurridos de cada épico hasta ayer, sin pasar su vencimiento / Σ duración de los épicos × 100. Usa los mismos épicos y el mismo conteo de días (hábiles y feriados), así que la diferencia entre ambos indica si el proyecto va adelantado o atrasado.

**Casos límite del avance ponderado:**

- Un épico sin fechas (o con fechas invertidas) queda fuera y se lista como *Sin duración planificada*.
- Un épico con fechas pero sin historias pesa su duración completa con 0 % (*Pendiente de descomposición*).
- Las UE sin épico se cuentan en las cantidades, pero no tienen peso.
- Con filtro de persona o sprint, el peso de cada UE se sigue calculando sobre el épico completo; el filtro solo elige qué UE se suman.
- Con filtro de estado, el porcentaje no aplica y se indica.

**Sprints.** Avance = completadas / alcance del sprint. Con historial de Jira se reconstruye la pertenencia y el estado de cada UE en el inicio y el cierre:

- *Comprometida*: estaba en el sprint al iniciarlo.
- *Arrastrada*: entró después del inicio porque Jira la movió al cerrar el sprint anterior (pasó con el SGCC Sprint 1 → 2, que se cerró después de abrir el siguiente). Cuenta como parte del compromiso.
- *Agregada*: entró después del inicio por otra razón.
- *Retirada o trasladada*: salió durante el sprint. No cuenta en el alcance ni como completada.
- *Ya completada al entrar*: no se cuenta en ese sprint (por ejemplo, la subtarea terminada en el Sprint 1 cuya historia se arrastró al Sprint 2).
- En sprints cerrados se usa el **estado al cierre**: lo terminado en el sprint siguiente no cuenta en el original.
- *Cumplimiento del compromiso* = completadas de (comprometidas + arrastradas) / (comprometidas + arrastradas).

**Personas incluidas.** Si alguna persona de `people` tiene `includeInMetrics`, solo cuentan las UE asignadas a esas personas y, con `includeUnassigned`, las que no tienen responsable. Las demás (por ejemplo, las asignadas a la Scrum Master) quedan fuera de **todas** las vistas: avance global, épicos, ponderación, sprints y personas. *Configuración* muestra cuántas quedaron fuera por este motivo. Si nadie tiene `includeInMetrics`, se cuentan todas.

**Personas.** Se usa el Assignee actual de cada UE: el de la subtarea, no el de su historia. Las UE sin responsable van a *Sin asignar*. Con personas incluidas, la vista muestra solo a esas personas y *Sin asignar*; si no, el interruptor *Solo el equipo configurado* oculta a quienes no están en `people`.

**Restricciones.** Una incidencia cuyo tipo está en `restrictionIssueTypes`, o cuyo título empieza por «Restricción» (en SGP no existe el tipo y se usa `🔒 Restricción · …`; se ignoran emojis, mayúsculas y tildes, y el plural «Restricciones…» no cuenta), es un impedimento externo: nunca es UE, no pertenece a ningún épico en los cálculos y no cuenta en el avance de nadie. En SGCC el tipo *Restricciones* es una subtarea, así que se registra dentro de la historia o tarea que bloquea; una historia cuyas únicas subtareas son restricciones sigue siendo su propia UE. Lo restringido es el padre (si es subtarea) más las incidencias que la restricción *bloquea* (vínculo *Blocks* saliente). Su épico y su sprint son los de lo restringido, y siguen las mismas exclusiones de épicos y sprints que el resto. No se filtran por persona: se muestran todas. *Días abierta* = días calendario desde la creación hasta hoy o, si ya se resolvió, hasta el último cambio de categoría de estado.

**Sin datos, no hay número.** Lo que no puede calcularse se muestra como *No calculable* con el motivo; no se inventan fechas, duraciones ni asignaciones.

## Pruebas

```bash
npm test             # frontend: reglas de cálculo (UE, ponderación, sprints, personas)
                     # backend: normalización, cliente de Jira, sesiones, configuración
npm run typecheck
```

`backend/src/contract/snapshot.ts` y `frontend/src/domain/contract.ts` deben ser idénticos; un test del backend lo comprueba.

## Despliegue

Un solo servicio web. Dos opciones equivalentes:

- **Render** (o similar con Node): `render.yaml` crea el servicio. Compila con `npm run install:all && npm run build` y arranca con `npm start`. En el panel se cargan `JIRA_EMAIL`, `JIRA_API_TOKEN` y `DASHBOARD_PASSWORD`; `SESSION_SECRET` se genera solo.
- **Cualquier plataforma con contenedores**: `Dockerfile` en la raíz produce una imagen con API y dashboard (`docker build -t jira-dashboard .` y `docker run -p 3100:3100 --env-file backend/.env jira-dashboard`).

Comprobación de salud: `GET /api/health`.

Con `DASHBOARD_PASSWORD` definido, el dashboard pide una contraseña compartida y emite una sesión firmada (`SESSION_HOURS`, 12 h por defecto). Sin ella, queda abierto; úsalo así solo en local.
