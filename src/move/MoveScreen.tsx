import { Alert, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Brand } from '@/src/components/Brand';
import { moveStyles as styles } from '@/src/move/styles';
import { useEffect, useRef } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { MoveHome } from '@/src/move/MoveHome';
import { MovePlayer } from '@/src/move/MovePlayer';
import { useMoveController } from '@/src/move/useMoveController';

export default function MoveScreen() {
  const move = useMoveController();
  const { moveSlotId } = useLocalSearchParams<{ moveSlotId?: string }>();
  const lastRequested = useRef<string | null>(null);

  useEffect(() => {
    if (!moveSlotId || typeof moveSlotId !== 'string') {
      lastRequested.current = null;
      return;
    }
    if (lastRequested.current === moveSlotId) return;
    // Opening an agenda item only prepares it. Playback still requires the
    // user's explicit tap on «Empezar sesión guiada».
    if (move.prepareWeeklySessionById(moveSlotId)) lastRequested.current = moveSlotId;
  }, [moveSlotId, move.activeSession]);

  if (move.clockError || (move.activeSession && !move.clockReady)) return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.content}>
        <Brand />
        <Text accessibilityRole="header" style={styles.title}>{move.clockError ? 'Reloj detenido' : 'Recuperando sesión…'}</Text>
        {move.clockError ? (
          <>
            <Text style={styles.recommendCopy}>No pudimos verificar el tiempo guardado. El entrenamiento seguirá en pausa.</Text>
            <Pressable accessibilityRole="button" style={styles.recommendUseButton} onPress={move.activateMove}>
              <Text style={styles.recommendUseText}>Reintentar recuperación</Text>
            </Pressable>
          </>
        ) : null}
      </View>
    </SafeAreaView>
  );
  if (move.activeSession && move.recoveryBlocked) return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.content}>
        <Brand />
        <Text accessibilityRole="header" style={styles.title}>No pudimos recuperar esta sesión</Text>
        <Text style={styles.recommendCopy}>La sesión guardada no contiene una rutina completa y verificable. No cambiaremos tus ejercicios ni registraremos un entrenamiento que no podemos comprobar.</Text>
        <Pressable accessibilityRole="button" style={styles.recommendUseButton} onPress={() => Alert.alert(
          '¿Cerrar sesión incompleta?',
          'Se quitará la sesión activa sin añadir un entrenamiento al historial. Tus entrenamientos anteriores se conservan.',
          [{ text: 'Cancelar', style: 'cancel' }, { text: 'Cerrar sesión', style: 'destructive', onPress: move.discardUnrecoverableSession }]
        )}>
          <Text style={styles.recommendUseText}>Cerrar sesión sin registrar</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
  if (move.activeSession && move.runtime) return <MovePlayer move={move} />;
  return <MoveHome move={move} />;
}