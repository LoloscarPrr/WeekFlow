import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { syncLivePlanReminders } from '@/src/services/notifications';
import { Alert } from 'react-native';
import {
  confirmWeeklyProposal, loadConfirmedWeeklyPlan, loadConfirmedWeeklyPlanForOffset,
  confirmedWeekNeedsReview,
} from '@/src/brain/weeklyPlanPersistence';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { hasKnownWorkRoster } from '@/src/domain/services/shiftSchedule';
import type { WeekSchedule } from '@/src/domain/entities/Shift';
import { loadDailyEnergy } from '@/src/brain/energyHistory';
import { hasPreparedNextWeek, loadWeekStateForOffset, loadPreviousWeekState } from '@/src/state/persistence';
import { loadDayState, loadMovePreferences, saveMovePreferences, loadMoveHistory } from '@/src/state/persistence';
import { sanitizeMovePreferences } from '@/src/move/adaptation';
import { loadHabitsState } from '@/src/habits/persistence';
import { proposeWeeklyPlan, type WeeklyProposal } from '@/src/brain/weeklyPlanner';
import { colors } from '@/src/theme/colors';

const days = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
function label(dateKey: string) {
  const [year, month, day] = dateKey.split('-').map(Number);
  const date = new Date(year, month - 1, day, 12);
  return days[date.getDay()] + ' ' + day;
}
export function WeeklyPlannerPreview({ week, selectedWeek = 0 }: { week: WeekSchedule; selectedWeek?: 0 | 1 }) {
  const [proposal, setProposal] = useState<WeeklyProposal | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirmed, setConfirmed] = useState(() => loadConfirmedWeeklyPlanForOffset(selectedWeek));
  useEffect(() => {
    setProposal(null);
    setSettingsOpen(false);
    setConfirmed(loadConfirmedWeeklyPlanForOffset(selectedWeek));
  }, [selectedWeek]);
  const [movePreferences, setMovePreferences] = useState(() => loadMovePreferences());
  useFocusEffect(useCallback(() => {
    setProposal(null);
    setConfirmed(loadConfirmedWeeklyPlanForOffset(selectedWeek));
    setMovePreferences(loadMovePreferences());
  }, [selectedWeek]));
  const reviewRequired = confirmedWeekNeedsReview(selectedWeek);
  const canPreview = (selectedWeek === 0 || hasPreparedNextWeek()) && hasKnownWorkRoster(loadWeekStateForOffset(selectedWeek));

  function configureMove(patch: Partial<typeof movePreferences>) {
    const next = sanitizeMovePreferences({ ...loadMovePreferences(), ...patch });
    saveMovePreferences(next);
    setMovePreferences(next);
    // An edited weekly target invalidates the old preview; confirmed plans
    // remain untouched until the user recalculates and explicitly confirms.
    setProposal(null);
  }
  function confirm() {
    if (!proposal) return;
    const result = confirmWeeklyProposal(proposal);
    if (!result.ok) {
      Alert.alert('Propuesta desactualizada', result.reason || 'Vuelve a calcular la semana.');
      setProposal(null);
      return;
    }
    setConfirmed(result.plan || null);
    setProposal(null);
    void syncLivePlanReminders().catch(error => console.warn('Could not synchronize confirmed habit reminders', error));
    Alert.alert('Actividades confirmadas', 'Guardamos tu plan de entrenamientos y hábitos. Tu horario de trabajo no cambió.');
  }
  function preview() {
    if (selectedWeek === 1 && !hasPreparedNextWeek()) {
      setProposal(null);
      Alert.alert('Horario pendiente', 'Configura o copia el horario de la próxima semana antes de organizar tus actividades.');
      return;
    }
    if (!hasKnownWorkRoster(loadWeekStateForOffset(selectedWeek))) {
      setProposal(null);
      Alert.alert('Horario pendiente', 'Configura los turnos o confirma que toda la semana es libre antes de planificar.');
      return;
    }
    const day = loadDayState();
    setProposal(proposeWeeklyPlan({
      week: loadWeekStateForOffset(selectedWeek),
      previousWeek: selectedWeek === 1 ? loadWeekStateForOffset(0) : loadPreviousWeekState(),
      habits: loadHabitsState(),
      settings: day.settings,
      energy: day.energy,
      energyByDate: loadDailyEnergy(),
      now: new Date(),
      weekOffset: selectedWeek,
      move: { preferences: loadMovePreferences(), history: loadMoveHistory() },
    }));
  }
  return (
    <View style={styles.card}>
      <Text style={styles.title}>Planificar actividades</Text>
      <Text style={styles.copy}>Revisa tu horario y luego elige una propuesta de entrenamientos y hábitos.</Text>
      {confirmed && !reviewRequired ? <Text style={styles.summary}>✓ Plan confirmado · {confirmed.moveSlots?.length ?? 0} Move · {confirmed.slots.length} hábitos</Text> : null}
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: settingsOpen }} style={styles.settingsToggle} onPress={() => setSettingsOpen((open) => !open)}>
        <Text style={styles.settingsText}>Move · {movePreferences.weeklyTargetSessions} por semana · {movePreferences.preferredSessionMinutes} min</Text>
        <Text style={styles.settingsArrow}>{settingsOpen ? '−' : '+'}</Text>
      </Pressable>
      {settingsOpen ? (
      <View style={styles.moveSettings}>
        <Text style={styles.heading}>🏃 Move · sesiones por semana</Text>
        <View style={styles.chips}>
          {[0, 1, 2, 3, 4, 5].map(count => (
            <Pressable key={count} accessibilityRole="button"
              accessibilityLabel={count === 0 ? 'No programar Move' : `Programar ${count} sesiones Move por semana`}
              onPress={() => configureMove({ weeklyTargetSessions: count })}
              style={[styles.chip, movePreferences.weeklyTargetSessions === count && styles.chipSelected]}>
              <Text style={[styles.chipText, movePreferences.weeklyTargetSessions === count && styles.chipTextSelected]}>
                {count === 0 ? 'Sin plan' : `${count}/sem`}
              </Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.heading}>Duración preferida por sesión</Text>
        <View style={styles.chips}>
          {([30, 45, 60] as const).map(minutes => (
            <Pressable key={minutes} accessibilityRole="button"
              onPress={() => configureMove({ preferredSessionMinutes: minutes })}
              style={[styles.chip, movePreferences.preferredSessionMinutes === minutes && styles.chipSelected]}>
              <Text style={[styles.chipText, movePreferences.preferredSessionMinutes === minutes && styles.chipTextSelected]}>
                {minutes} min
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
      ) : null}
      {reviewRequired ? (
        <Text style={styles.warning}>Tu horario o las condiciones de tu plan cambiaron. Revisa y confirma una nueva propuesta para mantener tus actividades y recordatorios al día.</Text>
      ) : null}
      {!canPreview ? <Text style={styles.copy}>Configura los turnos o confirma una semana libre para ver una propuesta.</Text> : null}
      <Pressable accessibilityRole="button" accessibilityState={{ disabled: !canPreview }} disabled={!canPreview} style={[styles.button, !canPreview && { opacity: 0.45 }]} onPress={preview}>
        <Text style={styles.buttonText}>{proposal ? 'Volver a calcular' : 'Ver propuesta semanal'}</Text>
      </Pressable>
      {proposal ? (
        <View style={styles.result}>
          <Text style={styles.heading}>{proposal.moveSlots.length} Move + {proposal.slots.length} hábitos · Semana del {label(proposal.weekStart)}</Text>
          {proposal.slots.length === 0 && proposal.moveSlots.length === 0
            ? <Text style={styles.copy}>No hay nuevas actividades en esta propuesta. Revisa tus objetivos y los avisos de abajo.</Text> : null}
          {proposal.moveSummary ? (
            <Text style={styles.heading}>🏃 Move · {proposal.moveSummary.completed + proposal.moveSummary.scheduled}/{proposal.moveSummary.requested} sesiones semanales cubiertas</Text>
          ) : null}
          {proposal.moveSlots.map(slot => (
            <View key={slot.id} style={styles.slot}>
              <Text style={styles.time}>{label(slot.date)} · {slot.start}–{slot.end} · {slot.durationMin} min</Text>
              <Text style={styles.name}>🏃 Move · {slot.muscles} · {slot.intensity}</Text>
              <Text style={styles.copy}>{slot.sampleExercises.join(' · ')}</Text>
              <Text style={styles.copy}>{slot.explanation}</Text>
            </View>
          ))}
          <Text style={styles.heading}>🌱 Hábitos · {proposal.slots.length} actividades</Text>
          {proposal.slots.map(slot => (
            <View key={slot.id} style={styles.slot}>
              <Text style={styles.time}>{label(slot.date)} · {slot.start}–{slot.end}</Text>
              <Text style={styles.name}>{slot.title}{slot.variant === 'mini' ? ' · mini' : ''}</Text>
              <Text style={styles.copy}>{slot.explanation}</Text>
            </View>
          ))}
          {proposal.shortfalls.map(missing => (
            <Text key={missing.habitId} style={styles.warning}>Pendiente: {missing.title} · {missing.completed + missing.scheduled}/{missing.requested} cubiertas.</Text>
          ))}
          {proposal.warnings.map((warning, index) => (
            <Text key={index} style={styles.warning}>• {warning}</Text>
          ))}
          <Text style={styles.foot}>Revisa toda la propuesta. Confirmar guarda sesiones de Move y Hábitos como plan semanal. No cambia turnos, preferencias Move, sueño, ejercicios realizados ni hábitos originales.</Text>
          <Pressable accessibilityRole="button" style={styles.button} onPress={confirm}>
            <Text style={styles.buttonText}>Confirmar actividades</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.discard} onPress={() => setProposal(null)}>
            <Text style={styles.discardText}>Descartar propuesta</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create({
  moveSettings: { gap: 9, backgroundColor: colors.surface2, borderRadius: 14, padding: 12, marginVertical: 5 },
  summary: { color: '#9DD9BD', fontSize: 12, lineHeight: 17 },
  settingsToggle: { minHeight: 44, paddingHorizontal: 12, borderRadius: 13, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface2, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  settingsText: { color: '#B3CBE6', fontSize: 12, fontWeight: '800', flex: 1 },
  settingsArrow: { color: '#92B9E6', fontSize: 19, fontWeight: '900' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderColor: colors.line, borderRadius: 12, paddingHorizontal: 12, minHeight: 42, justifyContent: 'center' },
  chipSelected: { borderColor: colors.blue, backgroundColor: '#173B68' },
  chipText: { color: colors.muted, fontSize: 12, fontWeight: '800' },
  chipTextSelected: { color: colors.text },
  card: { marginTop: 10, padding: 13, borderRadius: 17, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, gap: 8 },
  title: { color: colors.text, fontSize: 17, fontWeight: '900' },
  copy: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  button: { backgroundColor: colors.blue, borderRadius: 14, minHeight: 46, justifyContent: 'center', alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: '900', fontSize: 13 },
  result: { gap: 9, marginTop: 10 },
  heading: { color: colors.text, fontSize: 13, fontWeight: '900' },
  slot: { borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 10, gap: 3 },
  time: { color: '#76AFFF', fontSize: 12, fontWeight: '900' },
  name: { color: colors.text, fontSize: 14, fontWeight: '800' },
  warning: { color: '#E8BA7B', fontSize: 12, lineHeight: 17 },
  foot: { color: colors.muted, fontSize: 11, lineHeight: 16 },
  discard: { borderRadius: 12, borderWidth: 1, borderColor: colors.line, minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  discardText: { color: colors.text, fontWeight: '800' },
});
