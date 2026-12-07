import { useState } from 'react';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { Brand } from '@/src/components/Brand';
import { RefreshableScrollView } from '@/src/components/AppRefresh';
import { TimeEditModal } from '@/src/components/TimeEditModal';
import type { Energy } from '@/src/domain/entities/DailyState';
import { useNowController } from '@/src/presentation/now/useNowController';
import { colors } from '@/src/theme/colors';
import { shortLocalDateLabel } from '@/src/domain/services/calendarDate';

const energyOptions: { value: Energy; label: string; icon: string }[] = [
  { value: 'vigoroso', label: 'Vigoroso', icon: '🔋' },
  { value: 'bien', label: 'Bien', icon: '🙂' },
  { value: 'cansado', label: 'Cansado', icon: '😮‍💨' },
  { value: 'agotado', label: 'Agotado', icon: '😴' },
];

function remainingLabel(totalMinutes: number) {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours <= 0) return `${minutes} min restantes`;
  if (minutes === 0) return `${hours} h restantes`;
  return `${hours} h ${minutes} min restantes`;
}

function deltaLabel(deltaMinutes: number) {
  if (deltaMinutes === 0) return 'a la hora programada';
  const absolute = Math.abs(deltaMinutes);
  const hours = Math.floor(absolute / 60);
  const minutes = absolute % 60;
  const duration = hours > 0
    ? `${hours} h${minutes ? ` ${minutes} min` : ''}`
    : `${minutes} min`;
  return `${duration} ${deltaMinutes > 0 ? 'más tarde' : 'antes'}`;
}

export default function NowScreen() {
  const {
    dayState,
    shiftContext,
    refreshNow,
    updateEnergy,
    markActualExit,
    confirmExitReplan,
    correctActualExitTime,
    todayShift,
    snapshot,
    hasActualExit,
    exitImpact,
    needsExitReview,
    phase,
    workProgress,
    timelineMoments,
    live,
  } = useNowController();
  const [exitEditor, setExitEditor] = useState<{ key: string; at: string | null; end: string | null; time: string } | null>(null);
  const openExitEditor = () => setExitEditor({ key: shiftContext.key, at: dayState.actualExitAt, end: shiftContext.endAt, time: dayState.actualExit ?? '' });

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <RefreshableScrollView contentContainerStyle={styles.content} onRefreshData={refreshNow}>
        <Brand />

        <Text style={styles.section}>AHORA</Text>
        <View style={styles.liveCard}>
          <View style={styles.liveRow}>
            <View style={styles.liveIcon}><Text style={styles.emoji}>{live.icon}</Text></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.liveTitle}>{live.title}</Text>
              <Text style={styles.liveBlue}>{live.blue}</Text>
            </View>
          </View>
          <Text style={styles.liveCopy}>{live.copy}</Text>

          {phase === 'working' && workProgress && !hasActualExit ? (
            <View style={styles.workProgress}>
              <View style={styles.workProgressMeta}>
                <Text style={styles.workRemaining}>{remainingLabel(workProgress.remaining)}</Text>
                <Text style={styles.workPercent}>{workProgress.percent}%</Text>
              </View>
              <View style={styles.workTrack}>
                <View style={[styles.workFill, { width: `${workProgress.percent}%` }]} />
              </View>
            </View>
          ) : null}

          {(phase === 'working' || phase === 'after') && !hasActualExit ? (
            <Pressable style={styles.exitButton} onPress={markActualExit}>
              <Text style={styles.exitButtonText}>{phase === 'working' ? 'Ya salí' : 'Registrar salida ahora'}</Text>
            </Pressable>
          ) : null}

          {hasActualExit && needsExitReview && exitImpact ? (
            <View style={styles.exitReview}>
              <Text style={styles.exitReviewTitle}>Revisa el cambio de horario</Text>
              <Text style={styles.exitReviewCopy}>
                Saliste {deltaLabel(exitImpact.deltaMinutes)}. Regreso aprox. {exitImpact.homeAt} · recuperación {exitImpact.recoveryAt}.
              </Text>
              <Text style={styles.exitReviewMeta}>
                {exitImpact.flexibleCount} {exitImpact.flexibleCount === 1 ? 'bloque flexible espera' : 'bloques flexibles esperan'} tu confirmación.
              </Text>
              <View style={styles.exitReviewActions}>
                <Pressable style={styles.exitSecondary} onPress={openExitEditor}>
                  <Text style={styles.exitSecondaryText}>Corregir hora</Text>
                </Pressable>
                <Pressable style={styles.exitPrimary} onPress={confirmExitReplan}>
                  <Text style={styles.exitPrimaryText}>Aplicar reajuste</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={openExitEditor} style={styles.correctButton}>
                  <Text style={styles.correctButtonText}>Corregir hora</Text>
                </Pressable>
              </View>
            </View>
          ) : hasActualExit ? (
            <View style={styles.confirmation}>
              <Text style={styles.confirmationText}>Salida real registrada · {dayState.actualExit}</Text>
              <Text style={styles.confirmationMuted}>Tu planificación de regreso y recuperación se calcula desde la hora registrada.</Text>
              <Pressable onPress={() => setExitEditorOpen(true)} style={styles.correctButton}>
                <Text style={styles.correctButtonText}>Corregir hora</Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        {snapshot.commuteOutMin > 0 || snapshot.commuteBackMin > 0 ? (
          <Text style={styles.commute}>Traslado · {snapshot.commuteOutMin} min ida / {snapshot.commuteBackMin} min vuelta</Text>
        ) : null}

        <Text style={styles.section}>¿CÓMO LLEGAS HOY?</Text>
        <View style={styles.energyGrid}>
          {energyOptions.map((item) => {
            const active = item.value === dayState.energy;
            return (
              <Pressable key={item.value} accessibilityRole="radio" accessibilityState={{ checked: active }} style={[styles.energyButton, active && styles.energyButtonActive]} onPress={() => updateEnergy(item.value)}>
                <Text style={styles.energyIcon}>{item.icon}</Text>
                <Text style={[styles.energyText, active && styles.energyTextActive]}>{item.label}</Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.section}>LO QUE VIENE</Text>
        <View style={styles.timelineCard}>
          {timelineMoments.length ? timelineMoments.map((item, index) => {
            const actionable = item.type === 'move';
            const rowStyle = [styles.timelineRow, index === timelineMoments.length - 1 && styles.timelineRowLast];
            const key = `${item.dateLabel ?? ''}-${item.time}-${item.plannedMoveId ?? item.agendaIdentity ?? item.type}-${index}`;
            const content = (
              <>
                <Text style={styles.timelineTime}>{item.time}</Text>
                <Text style={styles.timelineIcon}>{item.icon}</Text>
                <View style={{ flex: 1 }}>
                  {item.dateLabel ? (
                    <Text style={styles.timelineDate}>{shortLocalDateLabel(item.dateLabel)}</Text>
                  ) : null}
                  <Text style={styles.timelineTitle}>{item.title}</Text>
                  <Text style={styles.timelineDetail}>{item.detail}</Text>
                  {actionable ? (
                    <Text style={styles.timelineAction}>
                      {item.plannedMoveId ? 'Preparar sesión de Move →' : 'Abrir Move →'}
                    </Text>
                  ) : null}
                </View>
              </>
            );
            return actionable ? (
              <Pressable
                key={key}
                style={rowStyle}
                onPress={() => {
                  if (item.plannedMoveId) {
                    router.push({ pathname: '/pillars', params: { moveSlotId: item.plannedMoveId } });
                  } else {
                    router.push('/pillars');
                  }
                }}
                accessibilityRole="button"
                accessibilityLabel={`Abrir ${item.title}`}
              >
                {content}
              </Pressable>
            ) : <View key={key} style={rowStyle}>{content}</View>;
          }) : (
            <View style={styles.emptyTimeline}>
              <Text style={styles.emptyTimelineTitle}>No hay más actividades próximas en esta lista.</Text>
              </View>
          )}
        </View>
      </RefreshableScrollView>
      <TimeEditModal
        visible={Boolean(exitEditor)}
        title="¿A qué hora saliste realmente?"
        description="Cambiaré la hora de salida y volveré a calcular el regreso, la recuperación y solo los bloques flexibles que dependan de ella."
        initialTime={exitEditor?.time ?? ''}
        saveLabel="Guardar salida"
        onCancel={() => setExitEditor(null)}
        onSave={(time) => {
          if (exitEditor && correctActualExitTime(time, exitEditor.key, exitEditor.at, exitEditor.end)) setExitEditor(null);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  commute: { color: colors.muted, fontSize: 12, marginTop: 12 },
  content: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 100 },
  hero: { marginTop: 24, marginBottom: 12 },
  eyebrow: { color: '#76AFFF', fontWeight: '800', letterSpacing: 4, fontSize: 14 },
  title: { color: colors.text, fontWeight: '900', fontSize: 30, lineHeight: 36, marginTop: 6 },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 26, padding: 18 },
  cardHead: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  brainIcon: { width: 54, height: 54, borderRadius: 18, backgroundColor: colors.surface2, borderWidth: 1, borderColor: '#2D75D8', alignItems: 'center', justifyContent: 'center' },
  emoji: { fontSize: 27 },
  cardTitle: { color: colors.text, fontSize: 20, fontWeight: '900' },
  muted: { color: colors.muted, fontSize: 14, lineHeight: 20, marginTop: 3 },
  stats: { flexDirection: 'row', gap: 8, marginTop: 16 },
  stat: { flex: 1, backgroundColor: colors.surface2, borderRadius: 18, borderWidth: 1, borderColor: colors.line, padding: 12, minHeight: 86 },
  statValue: { color: colors.text, fontSize: 15, fontWeight: '900' },
  statLabel: { color: colors.muted, fontSize: 12, marginTop: 7 },
  section: { color: '#76AFFF', fontWeight: '800', letterSpacing: 2.2, fontSize: 12, marginTop: 18, marginBottom: 9 },
  energyGrid: { flexDirection: 'row', gap: 8 },
  energyButton: { flex: 1, minHeight: 60, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3, paddingVertical: 6 },
  energyButtonActive: { borderColor: colors.blue, backgroundColor: '#12315A' },
  energyIcon: { fontSize: 20 },
  energyText: { color: colors.muted, fontSize: 10, fontWeight: '800', marginTop: 3 },
  energyTextActive: { color: colors.text },
  liveCard: { backgroundColor: '#102A4D', borderRadius: 20, borderWidth: 1, borderColor: '#2A5D99', padding: 15 },
  liveRow: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  liveIcon: { width: 46, height: 46, borderRadius: 23, borderWidth: 2, borderColor: colors.blue, alignItems: 'center', justifyContent: 'center' },
  liveTitle: { color: colors.text, fontWeight: '900', fontSize: 20, lineHeight: 25 },
  liveBlue: { color: '#5CA0FF', fontWeight: '900', fontSize: 15, marginTop: 5 },
  liveCopy: { color: '#C2D0E3', fontSize: 13, lineHeight: 19, marginTop: 10 },
  workProgress: { marginTop: 11 },
  workProgressMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  workRemaining: { color: '#DCE8F8', fontSize: 13, fontWeight: '900' },
  workPercent: { color: '#79B6FF', fontSize: 12, fontWeight: '900' },
  workTrack: { height: 7, marginTop: 9, borderRadius: 999, backgroundColor: '#081A31', overflow: 'hidden' },
  workFill: { height: '100%', borderRadius: 999, backgroundColor: colors.blue },
  exitButton: { marginTop: 12, minHeight: 48, justifyContent: 'center', backgroundColor: colors.blue, borderRadius: 14, alignItems: 'center' },
  exitButtonText: { color: '#FFFFFF', fontWeight: '900', fontSize: 14 },
  exitReview: { marginTop: 16, backgroundColor: '#352A14', borderWidth: 1, borderColor: '#80662D', borderRadius: 18, padding: 14 },
  exitReviewTitle: { color: '#F6D78A', fontWeight: '900', fontSize: 15 },
  exitReviewCopy: { color: '#E7D7B3', fontSize: 12, lineHeight: 18, marginTop: 6 },
  exitReviewMeta: { color: '#D3B66F', fontSize: 11, fontWeight: '800', marginTop: 7 },
  exitReviewActions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  exitSecondary: { flex: 1, borderWidth: 1, borderColor: '#80662D', borderRadius: 13, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  exitSecondaryText: { color: '#E7D7B3', fontSize: 12, fontWeight: '900' },
  exitPrimary: { flex: 1, backgroundColor: colors.blue, borderRadius: 13, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  exitPrimaryText: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  confirmation: { marginTop: 12, backgroundColor: '#0F4039', borderWidth: 1, borderColor: '#2C7569', borderRadius: 16, padding: 12 },
  confirmationText: { color: '#97E7D4', fontWeight: '900', fontSize: 14 },
  confirmationMuted: { color: '#A6C8C0', fontSize: 12, lineHeight: 18, marginTop: 5 },
  correctButton: { alignSelf: 'flex-start', marginTop: 10, paddingVertical: 5 },
  correctButtonText: { color: '#8FD8C8', fontSize: 11, fontWeight: '900' },
  timelineCard: { backgroundColor: colors.surface, borderRadius: 18, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 13 },
  timelineRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 9, minHeight: 50, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.line },
  timelineRowLast: { borderBottomWidth: 0 },
  timelineDate: { color: '#8FAECC', fontSize: 11, fontWeight: '700', marginBottom: 4 },
  timelineTime: { color: '#6EA8FF', fontSize: 13, fontWeight: '900', width: 48 },
  timelineIcon: { fontSize: 18, width: 24 },
  timelineTitle: { color: colors.text, fontSize: 14, fontWeight: '900' },
  timelineDetail: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 3 },
  timelineAction: { color: '#76AFFF', fontSize: 11, fontWeight: '900', marginTop: 7 },
  emptyTimeline: { paddingVertical: 18 },
  emptyTimelineTitle: { color: colors.text, fontSize: 14, fontWeight: '900' },
  emptyTimelineCopy: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 4 },
});
