import { useCallback, useMemo, useRef, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Brand } from '@/src/components/Brand';
import {
  MOVE_EXERCISE_LIBRARY,
  MOVE_PATTERN_LABELS,
  type MovePattern,
} from '@/src/move/exerciseCatalog';
import {
  moveExerciseEquipmentLabel,
  moveExerciseSelectionEligible,
} from '@/src/move/library';
import { isStrengthMovement, wantsStrength } from '@/src/move/strength';
import { MOVE_EXPERIENCE_OPTIONS, MOVE_INTENSITY_LABELS, recommendMoveIntensity, type MovePreferences } from '@/src/move/adaptation';
import { MoveSaveNotice, useMovePreferenceEdits } from '@/src/move/MovePreferenceEdits';
import { equipmentNames, moveBlockMessage } from '@/src/move/compatibilityCopy';
import { loadDayState, loadMoveHistory, loadMovePreferences } from '@/src/state/persistence';
import { colors } from '@/src/theme/colors';

const gearFilter = ['all', 'dumbbells', 'barbell', 'kettlebell', 'body', 'excluded'] as const;
type Gear = typeof gearFilter[number];
const gearLabels = { ...equipmentNames, all: 'Todo', body: 'Peso corporal', excluded: 'Descartados' };

type PatternFilter = 'all' | MovePattern;

const PATTERNS: { value: PatternFilter; label: string }[] = [
  { value: 'all', label: 'Todos' },
  ...Object.entries(MOVE_PATTERN_LABELS).map(([value, label]) => ({
    value: value as MovePattern,
    label,
  })),
];

function readLibraryDay() {
  const previous = loadMoveHistory()[0];
  return { energy: loadDayState().energy, feedback: previous?.feedback, stopped: Boolean(previous?.endedEarly) };
}

export default function MoveLibraryScreen() {
  const insets = useSafeAreaInsets();
  const [preferences, setPreferences] = useState<MovePreferences>(() => loadMovePreferences());
  const { updatePreferences, savedNotice } = useMovePreferenceEdits(setPreferences);
  const [day, setDay] = useState(readLibraryDay);
  const intensity = recommendMoveIntensity(day.energy, preferences.experience, day.feedback, day.stopped);
  const hasOpened = useRef(false);
  useFocusEffect(useCallback(() => {
    // The library can remain mounted while another tab edits the profile or energy.
    if (hasOpened.current) {
      setPreferences(loadMovePreferences());
      setDay(readLibraryDay());
    }
    hasOpened.current = true;
  }, []));
  const [query, setQuery] = useState('');
  const [pattern, setPattern] = useState<PatternFilter>('all');
  const [compatibleOnly, setCompatibleOnly] = useState(true);
  const [gear, setGear] = useState<Gear>('all');
  const [strengthOnly, setStrengthOnly] = useState(() => wantsStrength(preferences));

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return MOVE_EXERCISE_LIBRARY
      .filter(exercise => gear === 'all' || (gear === 'excluded' ? preferences.excludedExerciseIds.includes(exercise.id)
        : gear === 'body' ? !exercise.equipment?.length : exercise.equipment?.includes(gear)))
      .filter(exercise => !strengthOnly || isStrengthMovement(exercise))
      .filter((exercise) => pattern === 'all' || exercise.pattern === pattern)
      .filter((exercise) => !compatibleOnly || moveExerciseSelectionEligible(exercise, preferences))
      .filter((exercise) => {
        if (!needle) return true;
        const equipment = (exercise.equipment ?? []).map(item => equipmentNames[item]).join(' ');
        return `${exercise.title} ${MOVE_PATTERN_LABELS[exercise.pattern]} ${equipment}`
          .toLowerCase()
          .includes(needle);
      })
      .sort((a, b) => {
        if (a.pattern !== b.pattern) return a.pattern.localeCompare(b.pattern);
        if (a.difficulty !== b.difficulty) return a.difficulty - b.difficulty;
        return a.title.localeCompare(b.title);
      });
  }, [compatibleOnly, pattern, preferences, query, gear, strengthOnly]);

  const counts = useMemo(() => {
    const result = { allowed: 0, excluded: 0, locked: 0 };
    for (const exercise of filtered) {
      if (preferences.excludedExerciseIds.includes(exercise.id)) result.excluded++;
      else if (!moveExerciseSelectionEligible(exercise, preferences)) result.locked++;
      else result.allowed++;
    }
    return result;
  }, [filtered, preferences]);
  const experienceLabel = MOVE_EXPERIENCE_OPTIONS.find((item) => item.value === preferences.experience)?.label ?? 'Sin definir';

  function setExerciseAllowed(exerciseId: string, allowed: boolean) {
    updatePreferences(current => ({
      ...current,
      excludedExerciseIds: allowed
        ? current.excludedExerciseIds.filter(id => id !== exerciseId)
        : [...new Set([...current.excludedExerciseIds, exerciseId])],
    }));
  }

  function resetExerciseSelection() {
    const discarded = new Set(preferences.excludedExerciseIds);
    Alert.alert('¿Quitar todos tus descartes?', `Se quitarán ${discarded.size} descartes, incluidos los que ocultan los filtros. Se mantienen tus restricciones.`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Restablecer', onPress: () => updatePreferences(current => ({
        ...current, excludedExerciseIds: current.excludedExerciseIds.filter(id => !discarded.has(id)),
      })) },
    ]);
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingBottom: 120 + insets.bottom }]}
      >
        <View style={styles.top}>
          <Brand />
          <Pressable style={styles.back} onPress={() => router.back()}>
            <Text style={styles.backText}>Volver</Text>
          </Pressable>
        </View>

        <View style={styles.hero}>
          <Text style={styles.eyebrow}>MOVE · BIBLIOTECA</Text>
          <Text style={styles.title}>Tus ejercicios</Text>
          <Text style={styles.copy}>Toca ✓ para descartar o − para recuperar. Los cambios se guardan al instante. Los filtros solo cambian esta vista.</Text>
        </View>

        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Buscar ejercicio o equipo"
          placeholderTextColor="#60728E"
          style={styles.search}
          autoCapitalize="none"
          autoCorrect={false}
        />

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {gearFilter.map(value => (
            <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: value === gear }}
              style={[styles.chip, gear === value && styles.chipActive]} onPress={() => {
                setGear(value);
                if (value === 'excluded') { setStrengthOnly(false); setCompatibleOnly(false); setPattern('all'); setQuery(''); }
              }}>
              <Text style={[styles.chipText, gear === value && styles.chipTextActive]}>{gearLabels[value]}</Text>
            </Pressable>
          ))}
        </ScrollView>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: strengthOnly }}
            style={[styles.chip, strengthOnly && styles.chipActive]} onPress={() => { setPattern('all'); setStrengthOnly(value => !value); }}>
            <Text style={[styles.chipText, strengthOnly && styles.chipTextActive]}>{strengthOnly ? '✓ ' : ''}Solo fuerza</Text>
          </Pressable>
          {PATTERNS.filter(item => !strengthOnly || (item.value !== 'mobility' && item.value !== 'conditioning')).map((item) => {
            const active = pattern === item.value;
            return (
              <Pressable
                key={item.value} accessibilityRole="radio" accessibilityState={{ checked: active }}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setPattern(item.value)}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{item.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <Pressable
          accessibilityRole="checkbox" accessibilityState={{ checked: compatibleOnly }}
          style={[styles.compatible, compatibleOnly && styles.compatibleActive]}
          onPress={() => setCompatibleOnly((value) => !value)}
        >
          <Text style={styles.compatibleIcon}>{compatibleOnly ? '✓' : '○'}</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.compatibleTitle}>Solo compatibles con mi perfil actual</Text>
            <Text style={styles.compatibleCopy}>Filtra por nivel, equipo y restricciones. Intensidad de hoy · {MOVE_INTENSITY_LABELS[intensity]}</Text>
          </View>
        </Pressable>

        <View style={styles.selectionSummary}>
          <View style={{ flex: 1 }}>
            <Text style={styles.selectionTitle}>Tu nivel · {experienceLabel}</Text>
            <Text style={styles.selectionCopy}>En esta vista · {counts.allowed} permitidos · {counts.excluded} descartados · {counts.locked} bloqueados</Text>
          </View>
          {preferences.excludedExerciseIds.length > 0 ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Restablecer todos mis descartes" style={styles.resetButton} onPress={resetExerciseSelection}>
              <Text style={styles.resetText}>Restablecer todo</Text>
            </Pressable>
          ) : null}
        </View>

        {preferences.experience === 'sin_definir' ? (
          <Text style={styles.compatibleCopy}>Para registrar tu nivel, vuelve a Move y abre Ajustar entrenamiento → Perfil → Editar.</Text>
        ) : null}
        <Text style={styles.count}>{filtered.length} ejercicios visibles</Text>

        {!filtered.length ? <Text style={styles.copy}>Sin coincidencias. Revisa los filtros o desactiva «Solo compatibles» para ver los requisitos.</Text> : null}
        <View style={styles.list}>
          {filtered.map((exercise) => {
            const profileCompatible = moveExerciseSelectionEligible(exercise, preferences);
            const excludedByUser = preferences.excludedExerciseIds.includes(exercise.id);
            const compatible = profileCompatible && !excludedByUser;
            const reason = moveBlockMessage(exercise, preferences, intensity);
            // Removing a discard never overrides a profile block.
            const locked = !profileCompatible && !excludedByUser;
            const equipment = moveExerciseEquipmentLabel(exercise, preferences);
            const statusLabel = excludedByUser ? 'Descartado por ti' : locked ? 'No compatible' : 'Permitido por tu perfil';
            const statusSymbol = excludedByUser ? '−' : locked ? '🔒' : '✓';
            return (
              <View key={exercise.id} style={[styles.card, excludedByUser && styles.cardExcluded]}>
                <View style={styles.cardHead}>
                  <Text style={styles.icon}>{exercise.icon}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.exerciseTitle}>{exercise.title}</Text>
                    <Text style={styles.meta}>
                      {MOVE_PATTERN_LABELS[exercise.pattern]} · Dificultad {exercise.difficulty}/5 · Impacto {exercise.impact === 'low' ? 'bajo' : exercise.impact === 'medium' ? 'medio' : 'alto'}
                    </Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={locked ? `${exercise.title}. ${reason}` : `${statusLabel}. Toca para ${excludedByUser ? 'quitar el descarte de' : 'descartar'} ${exercise.title}`}
                    accessibilityState={{ disabled: locked }}
                    disabled={locked}
                    style={[
                      styles.statusButton,
                      compatible && styles.statusButtonAllowed,
                      excludedByUser && styles.statusButtonExcluded,
                      locked && styles.statusButtonLocked,
                    ]}
                    onPress={() => setExerciseAllowed(exercise.id, excludedByUser)}
                  >
                    <Text style={[
                      styles.statusSymbol,
                      compatible && styles.statusSymbolAllowed,
                      excludedByUser && styles.statusSymbolExcluded,
                    ]}>{statusSymbol}</Text>
                  </Pressable>
                </View>
                <Text style={[
                  styles.selectionState,
                  compatible && styles.selectionStateAllowed,
                  excludedByUser && styles.selectionStateExcluded,
                ]}>{statusLabel}</Text>
                {reason ? <Text style={styles.reason}>{reason}</Text> : null}
                {equipment ? <Text style={styles.equipment}>{equipment}</Text> :
                  !exercise.equipment?.length ? <Text style={styles.equipment}>Peso corporal</Text> : null}
                <Text style={styles.cue}>{exercise.cue}</Text>
                <Text style={styles.easier}>Más fácil: {exercise.easier}</Text>
              </View>
            );
          })}
        </View>
      </ScrollView>
      <MoveSaveNotice visible={savedNotice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 22 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  back: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  backText: { color: colors.text, fontWeight: '800', fontSize: 13 },
  hero: { marginTop: 24 },
  eyebrow: { color: '#76AFFF', fontWeight: '900', letterSpacing: 3, fontSize: 12 },
  title: { color: colors.text, fontWeight: '900', fontSize: 29, lineHeight: 35, marginTop: 7 },
  copy: { color: colors.muted, fontSize: 13, lineHeight: 20, marginTop: 8 },
  search: { marginTop: 16, minHeight: 50, borderRadius: 15, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, color: colors.text, paddingHorizontal: 14, fontSize: 14 },
  chips: { gap: 8, paddingVertical: 6 },
  chip: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 11, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface2 },
  chipActive: { borderColor: '#397EC4', backgroundColor: '#163B68' },
  chipText: { color: colors.muted, fontSize: 11, fontWeight: '900' },
  chipTextActive: { color: '#FFFFFF' },
  compatible: { minHeight: 66, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, padding: 12 },
  compatibleActive: { borderColor: '#397EC4', backgroundColor: '#102B4B' },
  compatibleIcon: { color: '#78B7FF', fontSize: 18, fontWeight: '900' },
  compatibleTitle: { color: colors.text, fontSize: 12, fontWeight: '900' },
  compatibleCopy: { color: '#A7BCD6', fontSize: 12, lineHeight: 17, marginTop: 2 },
  selectionSummary: { marginTop: 14, minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, padding: 12 },
  selectionTitle: { color: colors.text, fontSize: 12, fontWeight: '900' },
  selectionCopy: { color: colors.muted, fontSize: 10, lineHeight: 15, marginTop: 2 },
  resetButton: { minHeight: 38, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 11, borderWidth: 1, borderColor: '#376A9E', backgroundColor: '#102B4B' },
  resetText: { color: '#9CCBFF', fontSize: 10, fontWeight: '900' },
  count: { color: '#7F96B5', fontSize: 11, fontWeight: '900', marginTop: 16, marginBottom: 8 },
  list: { gap: 10 },
  card: { borderRadius: 18, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, padding: 14 },
  cardExcluded: { opacity: 0.74, borderColor: '#5B4B55' },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  icon: { fontSize: 24, width: 32 },
  exerciseTitle: { color: colors.text, fontSize: 14, fontWeight: '900' },
  meta: { color: '#7990AE', fontSize: 9, fontWeight: '800', marginTop: 3, lineHeight: 13 },
  statusButton: { width: 48, height: 48, borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  statusButtonAllowed: { borderColor: '#37796D', backgroundColor: '#103A35' },
  statusButtonExcluded: { borderColor: '#725D66', backgroundColor: '#241A22' },
  statusButtonLocked: { opacity: 0.55 },
  statusSymbol: { color: '#71829B', fontWeight: '900', fontSize: 18 },
  statusSymbolAllowed: { color: '#8FE0CD' },
  statusSymbolExcluded: { color: '#D8AEBE' },
  reason: { color: '#EBC889', fontSize: 12, lineHeight: 18, marginTop: 5 },
  selectionState: { alignSelf: 'flex-start', color: '#B8C8DF', fontSize: 11, fontWeight: '900', marginTop: 8 },
  selectionStateAllowed: { color: '#8FCFBE' },
  selectionStateExcluded: { color: '#C697A9' },
  equipment: { alignSelf: 'flex-start', color: '#8BC1FF', backgroundColor: '#102B4B', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 4, fontSize: 9, fontWeight: '900', marginTop: 10 },
  cue: { color: '#C4D2E5', fontSize: 11, lineHeight: 17, marginTop: 9 },
  easier: { color: '#8194AE', fontSize: 10, lineHeight: 15, marginTop: 5 },
});
