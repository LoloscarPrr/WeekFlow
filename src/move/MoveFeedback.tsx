import { KeyboardAwareTextInput as TextInput } from '@/src/components/KeyboardAwareScrollView';
import { CompletionAnimation } from '@/src/components/CompletionAnimation';
import { Pressable, Text, View } from 'react-native';
import { moveStyles as styles } from '@/src/move/styles';
import { MOVE_FEEDBACK, moveRecordDuration, type MoveController } from '@/src/move/useMoveController';

type MoveFeedbackProps = {
  move: MoveController;
};

export function MoveFeedback({ move }: MoveFeedbackProps) {
  const { feedback, feedbackNote, setFeedbackNote, savedFeedbackNote, noteSaved, setNoteSaved, lastRecord, celebratingSessionId, clearCompletionAnimation, applyFeedback, skipFeedback, saveNote, resetFinished } = move;
  if (!lastRecord) return null;

  const noteChanged = feedbackNote.trim() !== savedFeedbackNote;
  return (
    <View style={styles.finishCard}>
      {!lastRecord.endedEarly ? <CompletionAnimation
        play={!lastRecord.endedEarly && celebratingSessionId === lastRecord.id}
        onComplete={clearCompletionAnimation}
      /> : null}
      <Text style={styles.finishTitle}>{lastRecord.endedEarly ? 'Sesión interrumpida' : 'Sesión completada'}</Text>
      <Text style={styles.finishSummary}>{lastRecord.endedEarly ? 'Registrado' : 'Completado'} · {moveRecordDuration(lastRecord)}{typeof lastRecord.actualSeconds === 'number' ? ` · plan ${lastRecord.plannedMinutes} min` : ''}</Text>
      <Text style={styles.finishCopy}>¿Cómo se sintió esta sesión?</Text>
      <View style={styles.feedbackWrap}>
        {MOVE_FEEDBACK.map((item) => (
          <Pressable key={item} accessibilityRole="radio" accessibilityState={{ checked: feedback === item }} style={[styles.feedbackButton, feedback === item && styles.feedbackActive]} onPress={() => applyFeedback(item)}>
            <Text style={[styles.feedbackText, feedback === item && styles.feedbackTextActive]}>{item}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.feedbackHint}>Si cierras WeekFlow antes de responder, esta pregunta volverá a aparecer hoy. Puedes omitirla si no quieres responder.</Text>
      <Text style={styles.noteLabel}>Comentario opcional</Text>
      <TextInput
        value={feedbackNote}
        onChangeText={(value) => { setFeedbackNote(value); setNoteSaved(false); }}
        placeholder="Escribe una nota breve"
        placeholderTextColor="#64758F"
        multiline
        maxLength={240}
        style={styles.noteInput}
      />
      <Pressable accessibilityRole="button" accessibilityState={{ disabled: !noteChanged }} disabled={!noteChanged} style={[styles.noteButton, !noteChanged && styles.disabled]} onPress={saveNote}><Text style={styles.noteButtonText}>{noteSaved ? (savedFeedbackNote ? 'Nota guardada ✓' : 'Nota eliminada') : feedbackNote.trim() ? 'Guardar nota' : savedFeedbackNote ? 'Eliminar nota' : 'Guardar nota'}</Text></Pressable>
      <Pressable style={styles.secondaryWide} onPress={feedback ? resetFinished : skipFeedback}>
        <Text style={styles.secondaryButtonText}>{feedback ? 'Volver a Move' : 'Ahora no'}</Text>
      </Pressable>
    </View>
  );
}
