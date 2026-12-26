import {
  MOVE_AVOID_AREA_OPTIONS, MOVE_EXPERIENCE_OPTIONS, MOVE_INTENSITY_LABELS,
  hasDumbbellPair, type MoveEquipmentType, type MoveIntensity, type MovePreferences,
} from './adaptation';
import type { MoveExercise } from './exerciseCatalog';
import { moveExerciseBlock } from './library';

export const equipmentNames: Record<MoveEquipmentType, string> = {
  dumbbells: 'Mancuernas', barbell: 'Barra', kettlebell: 'Kettlebell', band: 'Banda', bench: 'Banco',
  pullupBar: 'Barra de dominadas', cable: 'Polea', machine: 'Máquina', suspension: 'Suspensión',
  medicineBall: 'Balón medicinal', jumpRope: 'Cuerda', stepBox: 'Cajón', foamRoller: 'Rodillo',
  weightedVest: 'Chaleco', battleRope: 'Cuerdas de batalla', parallelBars: 'Paralelas',
};

export function moveBlockMessage(exercise: MoveExercise, preferences: MovePreferences, intensity: MoveIntensity) {
  const block = moveExerciseBlock(exercise, preferences, intensity);
  const kit = preferences.equipment;
  switch (block) {
    case null: return null;
    case 'experience': {
      const level = MOVE_EXPERIENCE_OPTIONS.find(item => item.value === exercise.minExperience)?.label;
      return `Nivel mínimo · ${level}.${preferences.experience === 'sin_definir' ? ' Tu nivel está sin definir.' : ''}`;
    }
    case 'intensity':
      return `Intensidad mínima · ${MOVE_INTENSITY_LABELS[exercise.minIntensity!]}. Hoy · ${MOVE_INTENSITY_LABELS[intensity]}.`;
    case 'floor': return 'Necesita espacio en el suelo. «Puedo usar suelo» está desactivado.';
    case 'chair': return 'Necesita una silla. «Silla disponible» está desactivado.';
    case 'area': {
      const areas = MOVE_AVOID_AREA_OPTIONS.filter(a => preferences.avoidAreas.includes(a.value) && exercise.areas.includes(a.value));
      return 'Zona que elegiste evitar · ' + areas.map(a => a.label).join(', ');
    }
    case 'impact': return 'Tu perfil limita los ejercicios a bajo impacto.';
    case 'pair': return 'Necesita dos mancuernas del mismo peso.';
    case 'independent-bar': return 'Requiere una barra independiente. El conector está activo.';
    case 'dumbbells':
      if (kit.barbellSetup === 'assembled') return 'Las mancuernas están en la barra armada.';
      return exercise.singleDumbbell ? 'Falta una mancuerna.' : 'Faltan dos mancuernas del mismo peso.';
    case 'barbell':
      if (kit.barbellSetup === 'loose') return 'El kit está en modo «Mancuernas sueltas».';
      if (kit.barbellSetup === 'assembled' && !hasDumbbellPair(kit)) return 'El conector requiere dos mancuernas del mismo peso.';
      return 'Falta registrar el peso total de la barra.';
    default: return 'Falta equipo · ' + equipmentNames[block];
  }
}
