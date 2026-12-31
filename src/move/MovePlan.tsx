import { MOVE_MUSCLE_GROUPS, MOVE_MUSCLE_LABELS, describeTargetMuscles } from './muscles';
import { compatibleTargetedExercises } from './library';
import { KeyboardAwareTextInput as TextInput } from '@/src/components/KeyboardAwareScrollView';
import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { nextConfirmedMoveSlot } from '@/src/move/confirmedPlanSelection';
import { Alert, Pressable, Text, View } from 'react-native';
import {
  MOVE_AVOID_AREA_OPTIONS,
  MOVE_EXPERIENCE_OPTIONS,
  MOVE_FOCUS_OPTIONS,
  MOVE_GOAL_OPTIONS,
  selectedMoveGoals,
  MOVE_INTENSITY_LABELS,
  parseMoveOptionalNumber,
  hasDumbbellPair,
  moveEquipmentLabel,
  moveEquipmentAvailable,
  type BarbellSetup,
  type MoveEquipmentLoadField,
  type MoveEquipmentToggleField,
  type MoveTrainingStyle,
} from '@/src/move/adaptation';
import {
  moveExerciseEquipmentLabel,
  routineExercisePrescription,
  routineStyleLabel,
  routineSummary,
} from '@/src/move/library';
import { moveStyles as styles } from '@/src/move/styles';
import { shortLocalDateLabel } from '@/src/domain/services/calendarDate';
import { MOVE_DURATIONS, moveRecordDuration, type MoveController } from '@/src/move/useMoveController';

function OptionalMetricInput({ value, min, max, label, placeholder, onSave, equipment = false }: {
  value: number | null;
  min: number;
  max: number;
  label: string;
  placeholder: string;
  onSave: (next: number | null) => boolean;
  equipment?: boolean;
}) {
  const [draft, setDraft] = useState(value === null ? '' : String(value));
  useEffect(() => setDraft(value === null ? '' : String(value)), [value]);
  return (
    <TextInput
      value={draft}
      onChangeText={setDraft}
      style={equipment ? styles.equipmentInput : styles.metricInput}
      keyboardType="decimal-pad"
      placeholder={placeholder}
      placeholderTextColor="#60718A"
      accessibilityLabel={label}
      returnKeyType="done"
      onEndEditing={(event) => {
        const parsed = parseMoveOptionalNumber(event.nativeEvent.text, min, max);
        if (!parsed.ok) {
          setDraft(value === null ? '' : String(value));
          Alert.alert('Valor no válido', `${label}: escribe un número entre ${min} y ${max}, con hasta dos decimales. Conservamos el valor anterior.`);
          return;
        }
        const committed = parsed.value === value || onSave(parsed.value);
        const shown = committed ? parsed.value : value;
        setDraft(shown === null ? '' : String(shown));
      }}
    />
  );
}

function optionLabel<T extends string>(options: { value: T; label: string }[], value: T) {
  return options.find((item) => item.value === value)?.label ?? value;
}

const LOAD_EQUIPMENT: { field: MoveEquipmentLoadField; icon: string; title: string; copy: string; unit: string; min: number; max: number }[] = [
  { field: 'dumbbellsKg', icon: '🏋️', title: 'Mancuerna 1', copy: 'Peso de la primera', unit: 'kg', min: 0.25, max: 200 },
  { field: 'secondDumbbellKg', icon: '🏋️', title: 'Mancuerna 2', copy: 'Si tienes otra', unit: 'kg', min: 0.25, max: 200 },
  { field: 'kettlebellKg', icon: '🔔', title: 'Kettlebell', copy: 'Carga disponible', unit: 'kg', min: 0.25, max: 200 },
  { field: 'barbellKg', icon: '🏋️', title: 'Barra', copy: 'Peso total cargado', unit: 'kg', min: 1, max: 500 },
  { field: 'medicineBallKg', icon: '🏐', title: 'Balón medicinal', copy: 'Carga disponible', unit: 'kg', min: 0.25, max: 100 },
  { field: 'weightedVestKg', icon: '🎽', title: 'Chaleco lastrado', copy: 'Carga del chaleco', unit: 'kg', min: 0.25, max: 100 },
];

const SETUPS: { value: BarbellSetup; label: string }[] = [
  { value: 'loose', label: 'Mancuernas sueltas' },
  { value: 'assembled', label: 'Barra armada' },
];

const TOGGLE_EQUIPMENT: { field: MoveEquipmentToggleField; icon: string; title: string }[] = [
  { field: 'resistanceBand', icon: '➰', title: 'Banda de resistencia' },
  { field: 'bench', icon: '🛋️', title: 'Banco' },
  { field: 'pullupBar', icon: '🧗', title: 'Barra de dominadas' },
  { field: 'cableMachine', icon: '🎛️', title: 'Polea / cable' },
  { field: 'gymMachines', icon: '⚙️', title: 'Máquinas de gimnasio' },
  { field: 'suspensionTrainer', icon: '🪢', title: 'TRX / suspensión' },
  { field: 'jumpRope', icon: '🪢', title: 'Cuerda para saltar' },
  { field: 'stepBox', icon: '🪜', title: 'Step / cajón' },
  { field: 'foamRoller', icon: '🧻', title: 'Foam roller' },
  { field: 'battleRope', icon: '🌊', title: 'Battle rope' },
  { field: 'parallelBars', icon: '💪', title: 'Paralelas' },
];

const TRAINING_STYLES: { value: MoveTrainingStyle; label: string; copy: string }[] = [
  { value: 'auto', label: 'Auto', copy: 'Move decide según objetivo, energía, nivel y tiempo.' },
  { value: 'intervalos', label: 'Intervalos', copy: 'Ejercicios temporizados con pausas cortas.' },
  { value: 'series', label: 'Series', copy: 'Series de repeticiones con descanso.' },
  { value: 'amrap', label: 'AMRAP', copy: 'Circuito por rondas de tiempo, según tu nivel y energía.' },
];

function equipmentSummary(move: MoveController) {
  const { equipment } = move.preferences;
  const parts: string[] = [];
  for (const type of ['dumbbells', 'barbell', 'kettlebell'] as const) {
    const label = moveEquipmentLabel(type, move.preferences);
    if (label) parts.push(label);
  }
  if (equipment.resistanceBand) parts.push('Banda');
  if (equipment.bench) parts.push('Banco');
  if (equipment.pullupBar) parts.push('Dominadas');
  if (equipment.cableMachine) parts.push('Polea');
  if (equipment.gymMachines) parts.push('Máquinas');
  if (equipment.suspensionTrainer) parts.push('TRX');
  if (equipment.medicineBallKg) parts.push(`Balón ${equipment.medicineBallKg} kg`);
  if (equipment.jumpRope) parts.push('Cuerda');
  if (equipment.stepBox) parts.push('Step');
  if (equipment.foamRoller) parts.push('Roller');
  if (equipment.battleRope) parts.push('Battle rope');
  if (equipment.parallelBars) parts.push('Paralelas');
  if (equipment.weightedVestKg) parts.push(`Chaleco ${equipment.weightedVestKg} kg`);
  return parts.length ? parts.join(' · ') : 'Sin equipo externo registrado';
}

export function MovePlan({ move }: { move: MoveController }) {
  const [profileOpen, setProfileOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [equipmentOpen, setEquipmentOpen] = useState(false);
  const {
    duration,
    setDuration,
    lastRecord,
    extraOpen,
    setExtraOpen,
    preferences,
    effectivePreferences,
    preparedWeekly,
    confirmedMoveSlots,
    prepareWeeklySession,
    setFocus,
    setTargetMuscles,
    setExperience,
    setGoal,
    dailyGoal,
    setTrainingStyle,
    setWeightKg,
    setHeightCm,
    setEquipmentLoad,
    setBarbellSetup,
    toggleEquipment,
    toggleLowImpactOnly,
    toggleFloorAllowed,
    toggleChairAvailable,
    toggleAvoidArea,
    recommended,
    adaptiveIntensity,
    useRecommendation,
    preview,
    draftEdited,
    editPreview,
    resetPreview,
    routine,
    doneToday,
    startSession,
  } = move;

  const goals = selectedMoveGoals(preferences);
  const goalLabel = goals.map(goal => optionLabel(MOVE_GOAL_OPTIONS, goal)).join(' + ');
  const experienceLabel = optionLabel(MOVE_EXPERIENCE_OPTIONS, preferences.experience);
  const setup = preferences.equipment.barbellSetup ?? 'independent';
  const connected = setup !== 'independent';
  const missingBar = setup === 'assembled' && !moveEquipmentAvailable('barbell', preferences);
  const hasCompatibleTarget = !missingBar && !routine.unavailable && (!effectivePreferences.targetMuscles.length
    || compatibleTargetedExercises(effectivePreferences, adaptiveIntensity).length > 0);
  const todayKey = (() => {
    const today = new Date();
    return [today.getFullYear(), String(today.getMonth() + 1).padStart(2, '0'), String(today.getDate()).padStart(2, '0')].join('-');
  })();
  // A confirmed session remains actionable throughout its scheduled day even
  // after the clock time passes. A deep-linked slot takes precedence.
  const plannedMove = preparedWeekly ?? nextConfirmedMoveSlot(confirmedMoveSlots, todayKey, doneToday);

  return (
    <>
      {plannedMove ? (
        <View style={styles.recommendCard}>
          <Text style={styles.smallLabel}>ENTRENAMIENTO PROGRAMADO</Text>
          <Text style={styles.recommendTitle}>{shortLocalDateLabel(plannedMove.date)} · {plannedMove.start}–{plannedMove.end}</Text>
          <Text style={styles.preferenceCopy}>{plannedMove.muscles} · {plannedMove.durationMin} min · intensidad orientativa {plannedMove.intensity}</Text>
          {preparedWeekly?.id !== plannedMove.id ? <Pressable
            accessibilityRole="button"
            accessibilityLabel="Preparar entrenamiento semanal con sus músculos y duración"
            disabled={Boolean(move.activeSession)}
            style={styles.recommendUseButton}
            onPress={() => { if (!prepareWeeklySession(plannedMove)) Alert.alert('Entrenamiento no disponible', 'El plan cambió. Revisa los entrenamientos de tu semana.'); }}
          >
            <Text style={styles.recommendUseText}>Preparar sesión · {plannedMove.durationMin} min</Text>
          </Pressable> : <Text style={styles.preferenceCopy}>Entrenamiento preparado. Puedes iniciarlo desde el botón de abajo. Si cambias la duración o los músculos, prepararás una sesión libre.</Text>}
        </View>
      ) : null}
      {doneToday && !extraOpen && lastRecord ? (
        <View style={styles.doneTodayCard}>
          <Text style={styles.doneTodayIcon}>{lastRecord.endedEarly ? '•' : '✓'}</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.doneTodayTitle}>{lastRecord.endedEarly ? 'Sesión interrumpida hoy' : 'Entrenamiento completado hoy'}</Text>
            <Text style={styles.doneTodayCopy}>{moveRecordDuration(lastRecord)}{lastRecord.feedback ? ` · ${lastRecord.feedback}` : ''}</Text>
          </View>
          <Pressable style={styles.extraButton} onPress={() => setExtraOpen(true)}><Text style={styles.extraButtonText}>Otra sesión</Text></Pressable>
        </View>
      ) : null}

      {!doneToday || extraOpen ? (
        <>
          <View style={styles.recommendCard}>
            <View style={styles.recommendTop}>
              <View style={styles.moveIcon}><Text style={styles.moveEmoji}>🏃</Text></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.recommendEyebrow}>{doneToday ? 'OPCIONAL' : 'HOY'} · {MOVE_INTENSITY_LABELS[adaptiveIntensity].toUpperCase()}</Text>
                <Text style={styles.recommendTitle}>{recommended} min recomendados</Text>
              </View>
            </View>

            {duration !== recommended ? (
              <Pressable style={styles.recommendUseButton} onPress={useRecommendation}>
                <Text style={styles.recommendUseText}>Usar recomendación de {recommended} min</Text>
              </Pressable>
            ) : null}

            <Text style={styles.smallLabel}>Enfoque de hoy</Text>
            <View style={styles.profileChips}>
              {MOVE_FOCUS_OPTIONS.map((item) => {
                const active = preferences.focus === item.value;
                return (
                  <Pressable key={item.value} accessibilityRole="radio" accessibilityState={{ checked: active }} style={[styles.profileChip, styles.setupChip, active && styles.profileChipActive]} onPress={() => setFocus(item.value)}>
                    <Text style={[styles.profileChipText, active && styles.profileChipTextActive]}>{item.label}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.sessionSummary}>{describeTargetMuscles(effectivePreferences.targetMuscles)} · {routineStyleLabel(routine.style)}</Text>
            <Text style={styles.compactLabel}>Tiempo disponible</Text>
            <View style={styles.durationRow}>
              {MOVE_DURATIONS.map((item) => (
                <Pressable key={item} accessibilityRole="radio" accessibilityState={{ checked: duration === item }} accessibilityLabel={`Entrenar ${item} minutos`} style={[styles.duration, duration === item && styles.durationActive]} onPress={() => setDuration(item)}>
                  <Text style={[styles.durationText, duration === item && styles.durationTextActive]}>{item} min</Text>
                </Pressable>
              ))}
            </View>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: equipmentOpen }}
              style={styles.disclosureButton} onPress={() => setEquipmentOpen(open => !open)}>
              <Text style={styles.disclosureTitle}>Equipo de hoy</Text>
              <Text style={styles.disclosureTitle}>{equipmentOpen ? 'Cerrar' : 'Editar'}</Text>
            </Pressable>
            <Text style={styles.kitSummary}>{equipmentSummary(move)}</Text>
            {equipmentOpen ? (
              <>
                <Text style={styles.kitHint}>Al terminar de escribir cada peso, pulsa Listo para guardarlo.</Text>
                <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: connected }}
                  style={[styles.profileChip, styles.setupChip, connected && styles.profileChipActive]}
                  onPress={() => setBarbellSetup(connected ? 'independent' : 'loose')}>
                  <Text style={[styles.profileChipText, connected && styles.profileChipTextActive]}>
                    {connected ? '✓  ' : '○  '}Armo la barra con las dos mancuernas
                  </Text>
                </Pressable>
                <Text style={styles.kitHint}>{connected
                  ? 'Anota el peso total de la barra armada, incluido el conector. Elige un montaje por sesión.'
                  : 'Registra solo el equipo que tienes. Deja en blanco lo que no uses. La barra se considera independiente.'}</Text>
                <View style={styles.equipmentGrid}>
                  {LOAD_EQUIPMENT.map((item) => {
                    const value = preferences.equipment[item.field] ?? null;
                    const active = typeof value === 'number' && value > 0;
                    return (
                      <View key={item.field} style={[styles.equipmentCard, active && styles.equipmentCardActive]}>
                        <Text style={styles.equipmentTitle}>{item.title}</Text>
                        <Text style={styles.equipmentCopy}>{item.copy}</Text>
                        <View style={styles.metricInputWrap}>
                          <OptionalMetricInput value={value} min={item.min} max={item.max} label={`${item.title} (${item.unit})`} placeholder="Sin equipo" equipment onSave={(next) => setEquipmentLoad(item.field, next)} />
                          <Text style={styles.metricUnitText}>{item.unit}</Text>
                        </View>
                      </View>
                    );
                  })}
                </View>

              </>
            ) : null}
            {connected ? (
              <View style={styles.profileChips}>
                {SETUPS.map(item => (
                  <Pressable key={item.value} accessibilityRole="radio" accessibilityState={{ checked: setup === item.value }}
                    style={[styles.profileChip, styles.setupChip, setup === item.value && styles.profileChipActive]}
                    onPress={() => setBarbellSetup(item.value)}>
                    <Text style={[styles.profileChipText, setup === item.value && styles.profileChipTextActive]}>{item.label}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            {setup !== 'assembled' && preferences.equipment.dumbbellsKg && preferences.equipment.secondDumbbellKg
              && !hasDumbbellPair(preferences.equipment) ? (
              <Text style={styles.kitHint}>Pesos distintos. Move usará una mancuerna a la vez.</Text>
            ) : null}
            {!hasCompatibleTarget ? (
              <>
                <Text style={styles.settingWarning}>{missingBar
                  ? 'Para usar el conector, registra dos mancuernas del mismo peso y el total de la barra en Equipo de hoy.'
                  : routine.unavailable ?? 'Revisa tu equipo y las restricciones del perfil.'}</Text>
                <View style={styles.profileChips}>
                  {effectivePreferences.targetMuscles.length && !missingBar ? (
                    <Pressable style={[styles.profileChip, styles.setupChip]} onPress={() => setTargetMuscles([])}>
                      <Text style={styles.recommendUseText}>Usar cuerpo completo</Text>
                    </Pressable>
                  ) : null}
                  <Pressable style={[styles.profileChip, styles.setupChip]} onPress={() => setEquipmentOpen(true)}>
                    <Text style={styles.recommendUseText}>Editar equipo</Text>
                  </Pressable>
                  {!missingBar ? (
                    <Pressable style={[styles.profileChip, styles.setupChip]} onPress={() => router.push('/move-library')}>
                      <Text style={styles.recommendUseText}>Revisar descartes</Text>
                    </Pressable>
                  ) : null}
                </View>
              </>
            ) : (
              <>
                {setup === 'assembled' && !preview.some(ex => ex.equipment?.includes('barbell')) ? (
                  <Text style={styles.settingWarning}>La barra no entra en esta rutina. Revisa tu nivel, la intensidad de hoy, los músculos y los descartes.</Text>
                ) : null}
                <Pressable accessibilityRole="button" accessibilityState={{ expanded: previewOpen }} style={styles.previewToggle} onPress={() => setPreviewOpen((open) => !open)}>
                  <Text style={styles.previewToggleText}>Ver rutina · {preview.length} ejercicios{routine.style === 'series' ? ` · ${routine.steps.length} series` : ''}</Text>
                  <Text style={styles.disclosureArrow}>{previewOpen ? '−' : '+'}</Text>
                </Pressable>
                {previewOpen ? (
                <View style={styles.libraryCard}>
                  {preview.map((exercise, index) => {
                    const equipment = moveExerciseEquipmentLabel(exercise, preferences);
                    return (
                      <View key={exercise.id} style={[styles.libraryRow, index === preview.length - 1 && styles.libraryRowLast]}>
                        <Text style={styles.libraryIcon}>{exercise.icon}</Text>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.libraryTitle}>{exercise.title}</Text>
                          {equipment ? <Text style={styles.equipmentBadge}>{equipment}</Text> : null}
                          {routineExercisePrescription(routine, exercise.id) ? (
                            <Text style={styles.prescriptionBadge}>{routineExercisePrescription(routine, exercise.id)}</Text>
                          ) : null}
                          <Text style={styles.libraryCopy}>{exercise.cue}</Text>
                          <View style={[styles.profileChips, { marginTop: 8 }]}>
                            <Pressable accessibilityRole="button" accessibilityLabel={`Cambiar ${exercise.title}`} style={styles.profileChip} onPress={() => editPreview(exercise.id)}>
                              <Text style={styles.profileChipText}>Cambiar</Text>
                            </Pressable>
                            <Pressable accessibilityRole="button" accessibilityLabel={`Quitar ${exercise.title}`} style={styles.profileChip} onPress={() => editPreview(exercise.id, true)}>
                              <Text style={styles.profileChipText}>Quitar</Text>
                            </Pressable>
                          </View>
                        </View>
                      </View>
                    );
                  })}
                  {draftEdited ? <Pressable accessibilityRole="button" style={styles.profileChip} onPress={resetPreview}>
                    <Text style={styles.profileChipText}>Restablecer rutina original</Text>
                  </Pressable> : null}
                  <Text style={styles.libraryNote}>{routineStyleLabel(routine.style)} · {routineSummary(routine)}</Text>
                </View>
                ) : null}
                <Text style={styles.kitHint}>{Math.round(routine.totalSeconds / 60)} min estimados, incluidos los descansos.
                  {routine.style === 'series' ? ' Tú marcas el fin de cada serie.' : ''}</Text>
              </>
            )}
            <Pressable accessibilityRole="button" accessibilityState={{ disabled: !hasCompatibleTarget }} disabled={!hasCompatibleTarget} style={[styles.primaryButton, !hasCompatibleTarget && styles.disabled]} onPress={startSession}>
              <Text style={styles.primaryButtonText}>Empezar sesión guiada</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: detailsOpen }} style={styles.disclosureButton} onPress={() => setDetailsOpen((open) => !open)}>
              <Text style={styles.disclosureTitle}>Ajustar entrenamiento</Text>
              <Text style={styles.disclosureArrow}>{detailsOpen ? '−' : '+'}</Text>
            </Pressable>
            {detailsOpen ? (
              <>
            <Text style={styles.smallLabel}>Perfil</Text>
            <View style={styles.preferenceButton}>
              <Text style={styles.preferenceIcon}>👤</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.preferenceTitleActive}>{goalLabel} · {experienceLabel}</Text>
                <Text style={styles.preferenceCopy}>{equipmentSummary(move)}</Text>
              </View>
              <Pressable style={styles.profileChip} onPress={() => setProfileOpen((open) => !open)}>
                <Text style={styles.profileChipText}>{profileOpen ? 'Cerrar' : 'Editar'}</Text>
              </Pressable>
            </View>

            {profileOpen ? (
              <>
                <View style={styles.profilePanel}>
                  <Text style={styles.profileSubLabel}>OBJETIVOS DE ENTRENAMIENTO</Text>
                  <Text style={styles.libraryCopy}>Elige uno o más. Si eliges varios, se alternan por día.</Text>
                  {goals.length > 1 ? <Text style={styles.libraryCopy}>Hoy: {optionLabel(MOVE_GOAL_OPTIONS, dailyGoal)}</Text> : null}
                  <View style={styles.profileChips}>
                    {MOVE_GOAL_OPTIONS.map((item) => {
                      const active = goals.includes(item.value);
                      return (
                        <Pressable key={item.value} accessibilityRole="checkbox" accessibilityState={{ checked: active }} style={[styles.profileChip, active && styles.profileChipActive]} onPress={() => setGoal(item.value)}>
                          <Text style={[styles.profileChipText, active && styles.profileChipTextActive]}>{item.label}</Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <Text style={styles.profileSubLabel}>EXPERIENCIA</Text>
                  <View style={styles.profileChips}>
                    {MOVE_EXPERIENCE_OPTIONS.map((item) => {
                      const active = preferences.experience === item.value;
                      return (
                        <Pressable key={item.value} style={[styles.profileChip, active && styles.profileChipActive]} onPress={() => setExperience(item.value)}>
                          <Text style={[styles.profileChipText, active && styles.profileChipTextActive]}>{item.label}</Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <View style={styles.metricRow}>
                    <View style={styles.metricField}>
                      <Text style={styles.metricLabel}>Peso</Text>
                      <View style={styles.metricInputWrap}>
                        <OptionalMetricInput value={preferences.weightKg} min={1} max={500} label="Peso (kg)" placeholder="Opcional" onSave={setWeightKg} />
                        <Text style={styles.metricUnitText}>kg</Text>
                      </View>
                    </View>
                    <View style={styles.metricField}>
                      <Text style={styles.metricLabel}>Altura</Text>
                      <View style={styles.metricInputWrap}>
                        <OptionalMetricInput value={preferences.heightCm} min={50} max={260} label="Altura (cm)" placeholder="Opcional" onSave={setHeightCm} />
                        <Text style={styles.metricUnitText}>cm</Text>
                      </View>
                    </View>
                  </View>
                </View>

                <Text style={styles.smallLabel}>Otros equipos y apoyos</Text>
                <View style={styles.profileChips}>
                  {TOGGLE_EQUIPMENT.map((item) => {
                    const active = preferences.equipment[item.field];
                    return (
                      <Pressable
                        key={item.field}
                        style={[styles.profileChip, active && styles.profileChipActive]}
                        onPress={() => toggleEquipment(item.field)}
                      >
                        <Text style={[styles.profileChipText, active && styles.profileChipTextActive]}>{item.icon} {item.title}</Text>
                      </Pressable>
                    );
                  })}
                </View>


                <Text style={styles.smallLabel}>Preferencias de ejercicio</Text>
                <View style={styles.profileChips}>
                  <Pressable style={[styles.profileChip, preferences.chairAvailable && styles.profileChipActive]} onPress={toggleChairAvailable}>
                    <Text style={[styles.profileChipText, preferences.chairAvailable && styles.profileChipTextActive]}>🪑 Silla disponible</Text>
                  </Pressable>
                  <Pressable style={[styles.profileChip, preferences.floorAllowed && styles.profileChipActive]} onPress={toggleFloorAllowed}>
                    <Text style={[styles.profileChipText, preferences.floorAllowed && styles.profileChipTextActive]}>⬇️ Puedo usar suelo</Text>
                  </Pressable>
                  <Pressable style={[styles.profileChip, preferences.lowImpactOnly && styles.profileChipActive]} onPress={toggleLowImpactOnly}>
                    <Text style={[styles.profileChipText, preferences.lowImpactOnly && styles.profileChipTextActive]}>🌿 Solo bajo impacto</Text>
                  </Pressable>
                </View>
                {!preferences.floorAllowed && (preferences.focus === 'fuerza' || preferences.targetMuscles.includes('pecho')) ? (
                  <Text style={styles.preferenceCopy}>Si tienes un espacio adecuado y puedes entrenar en el suelo, activa «Puedo usar suelo» para incluir ejercicios como flexiones y planchas.</Text>
                ) : null}

                <Text style={styles.profileSubLabel}>ZONAS A EVITAR</Text>
                <View style={styles.profileChips}>
                  {MOVE_AVOID_AREA_OPTIONS.map((item) => {
                    const active = preferences.avoidAreas.includes(item.value);
                    return (
                      <Pressable key={item.value} style={[styles.profileChip, active && styles.profileChipActive]} onPress={() => toggleAvoidArea(item.value)}>
                        <Text style={[styles.profileChipText, active && styles.profileChipTextActive]}>{item.icon} {item.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>

              </>
            ) : null}

            <Pressable style={styles.recommendUseButton} onPress={() => router.push('/move-library')}>
              <Text style={styles.recommendUseText}>Biblioteca de ejercicios</Text>
            </Pressable>

            <Text style={styles.smallLabel}>Músculos de la sesión · {describeTargetMuscles(effectivePreferences.targetMuscles)}</Text>
            {preparedWeekly ? <Text style={styles.preferenceCopy}>Enfoque temporal del plan semanal. No modifica tu perfil general hasta que elijas otros músculos para una sesión libre.</Text> : null}
            <View style={styles.profileChips}>
              <Pressable
                disabled={Boolean(move.activeSession)}
                style={[styles.profileChip, !effectivePreferences.targetMuscles.length && styles.profileChipActive]}
                onPress={() => setTargetMuscles([])}
              >
                <Text style={[styles.profileChipText, !effectivePreferences.targetMuscles.length && styles.profileChipTextActive]}>Cuerpo completo</Text>
              </Pressable>
              {MOVE_MUSCLE_GROUPS.map((group) => {
                const active = effectivePreferences.targetMuscles.includes(group);
                return (
                  <Pressable
                    key={group}
                    disabled={Boolean(move.activeSession)}
                    accessibilityRole="button"
                    accessibilityLabel={`Entrenar ${MOVE_MUSCLE_LABELS[group]}`}
                    style={[styles.profileChip, active && styles.profileChipActive]}
                    onPress={() => setTargetMuscles(group)}
                  >
                    <Text style={[styles.profileChipText, active && styles.profileChipTextActive]}>{MOVE_MUSCLE_LABELS[group]}</Text>
                  </Pressable>
                );
              })}
            </View>
            {!hasCompatibleTarget ? (
              <Text style={styles.preferenceCopy}>Revisa el equipo y los músculos elegidos para completar la sesión.</Text>
            ) : null}

            <Text style={styles.smallLabel}>Formato de sesión</Text>
            <View style={styles.profileChips}>
              {TRAINING_STYLES.map((item) => {
                const active = preferences.trainingStyle === item.value;
                return (
                  <Pressable
                    key={item.value}
                    style={[styles.profileChip, active && styles.profileChipActive]}
                    onPress={() => setTrainingStyle(item.value)}
                  >
                    <Text style={[styles.profileChipText, active && styles.profileChipTextActive]}>{item.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.preferenceCopy}>Frecuencia semanal: Semana → Planificar actividades.</Text>

              </>
            ) : null}
          </View>


        </>
      ) : null}

      {!doneToday && lastRecord ? (
        <View style={styles.lastCard}>
          <Text style={styles.lastLabel}>ÚLTIMA SESIÓN</Text>
          <Text style={styles.lastValue}>{moveRecordDuration(lastRecord)}{lastRecord.feedback ? ` · ${lastRecord.feedback}` : ''}</Text>
        </View>
      ) : null}
    </>
  );
}

