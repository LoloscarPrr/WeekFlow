import { buildGardenPillars, foodMomentsThisWeek, moveSessionsThisWeek } from '../src/garden/summary';
import type { RestView } from '../src/application/useCases/getRestView';
import type { FoodDayRecord, MoveSessionRecord } from '../src/state/persistence';

function equal<T>(actual: T, expected: T, message: string) {
  if (!Object.is(actual, expected)) throw new Error(`${message}: esperaba ${String(expected)}, recibí ${String(actual)}`);
}

const now = new Date(2026, 9, 2, 12, 0);
const moveHistory: MoveSessionRecord[] = [
  {
    id: 'this-week',
    startedAt: new Date(2026, 8, 30, 10, 0).toISOString(),
    finishedAt: new Date(2026, 8, 30, 10, 20).toISOString(),
    plannedMinutes: 20,
    completedSteps: 4,
    totalSteps: 4,
    endedEarly: false,
    feedback: null,
  },
  {
    id: 'last-week',
    startedAt: new Date(2026, 8, 27, 10, 0).toISOString(),
    finishedAt: new Date(2026, 8, 27, 10, 20).toISOString(),
    plannedMinutes: 20,
    completedSteps: 4,
    totalSteps: 4,
    endedEarly: false,
    feedback: null,
  },
];

const foodHistory: FoodDayRecord[] = [
  { date: '2026-10-01', entries: [
    { id: 'a', at: new Date(2026, 9, 1, 12, 0).toISOString(), title: 'Almuerzo', kind: 'meal', source: 'manual' },
    { id: 'b', at: new Date(2026, 9, 1, 20, 0).toISOString(), title: 'Cena', kind: 'meal', source: 'manual' },
  ] },
  { date: '2026-09-27', entries: [
    { id: 'old', at: new Date(2026, 8, 27, 12, 0).toISOString(), title: 'Almuerzo', kind: 'meal', source: 'manual' },
  ] },
];

equal(moveSessionsThisWeek(moveHistory, now), 1, 'solo cuenta Move de la semana local actual');
equal(foodMomentsThisWeek(foodHistory, now), 2, 'solo cuenta momentos Food de la semana local actual');

const restView: RestView = {
  heroTitle: 'Descanso',
  contextTitle: 'Próximo turno',
  contextCopy: 'Plan real',
  contextMeta: 'Próxima entrada',
  content: {
    kind: 'plan',
    sectionTitle: 'PRÓXIMO DESCANSO',
    plan: { windDownAt: 'jue · 01:25', sleepAt: '02:10', wakeAt: '10:10', nextStart: '13:00', nap: null },
  },
};

const pillars = buildGardenPillars({ moveHistory, foodHistory, restView, now });
equal(pillars.length, 8, 'Jardín conserva los ocho pilares canónicos');
equal(pillars.find((item) => item.key === 'move')?.evidence, '1 sesión completada esta semana.', 'Movimiento muestra evidencia real');
equal(pillars.find((item) => item.key === 'food')?.evidence, '2 momentos registrados esta semana.', 'Food muestra evidencia real');
equal(pillars.find((item) => item.key === 'rest')?.status, 'Plan orientativo', 'Rest con plan no afirma equilibrio');
equal(pillars.find((item) => item.key === 'relationships')?.status, 'Por configurar', 'sin hábitos el pilar invita a configurarlos, sin inventar actividad');

const empty = buildGardenPillars({
  moveHistory: [],
  foodHistory: [],
  restView: { ...restView, content: { kind: 'empty', sectionTitle: 'PRÓXIMO DESCANSO' } },
  now,
});
equal(empty.find((item) => item.key === 'move')?.status, 'Sin registros', '0 sesiones se expresa sin score');
equal(empty.find((item) => item.key === 'food')?.status, 'Sin registros', '0 registros se expresa sin score');
equal(empty.find((item) => item.key === 'rest')?.status, 'Sin datos', 'Rest sin plan no inventa descanso');

console.log('✓ Jardín resume pilares con evidencia real, sin score ni datos inventados');

const interrupted = {...moveHistory[0], id:'interrupted', endedEarly:true, completedSteps:1};
const future = {...moveHistory[0], id:'future', finishedAt:new Date(2026,9,3,10).toISOString()};
equal(moveSessionsThisWeek([interrupted, future], now), 0, 'interrupted and future sessions are not completed');
const mixed = buildGardenPillars({moveHistory:[moveHistory[0],interrupted,future],foodHistory,restView,now});
equal(mixed.find(item=>item.key==='move')?.evidence,'1 sesión completada esta semana. 1 interrumpida.','separate completed and interrupted sessions');
equal(mixed.find(item=>item.key==='move')?.status,'Con registros','movement does not infer wellbeing');
equal(mixed.find(item=>item.key==='food')?.status,'Con registros','food records do not imply nutritional balance');
equal(foodMomentsThisWeek([{date:'2026-10-02',entries:[{...foodHistory[0].entries[0],at:new Date(2026,9,2,20).toISOString()}]}],now),0,'future meals are not evidence yet');
