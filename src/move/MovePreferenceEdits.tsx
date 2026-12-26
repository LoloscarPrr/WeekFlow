import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { editMovePreferences } from '@/src/state/persistence';
import type { MovePreferences } from './adaptation';

export function useMovePreferenceEdits(setPreferences: (preferences: MovePreferences) => void) {
  const [savedNotice, setSavedNotice] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dismiss = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    setSavedNotice(false);
  }, []);
  useFocusEffect(useCallback(() => dismiss, [dismiss]));

  function updatePreferences(edit: (current: MovePreferences) => MovePreferences) {
    dismiss();
    try {
      const result = editMovePreferences(edit);
      setPreferences(result.preferences);
      if (result.status === 'conflict') {
        Alert.alert('La configuración cambió', 'Revisa los valores guardados y vuelve a aplicar el cambio.');
        return false;
      }
      if (result.status === 'saved') {
        setSavedNotice(true);
        timer.current = setTimeout(dismiss, 2200);
      }
      return true;
    } catch {
      Alert.alert('No se pudo confirmar el guardado', 'Vuelve a abrir Move y revisa el último cambio.');
      return false;
    }
  }
  return { updatePreferences, savedNotice };
}

// Outside the scroll container so feedback remains visible on long lists.
export function MoveSaveNotice({ visible }: { visible: boolean }) {
  const insets = useSafeAreaInsets();
  if (!visible) return null;
  return (
    <View style={[styles.notice, { top: insets.top + 8 }]} pointerEvents="none">
      <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.message}>✓ Cambios guardados</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: { position: 'absolute', left: 16, right: 16, alignItems: 'center', zIndex: 2 },
  message: { color: '#D5FFF2', backgroundColor: '#103A35', borderColor: '#37796D', borderWidth: 1, borderRadius: 14,
    paddingVertical: 10, paddingHorizontal: 16, fontSize: 14, fontWeight: '700', textAlign: 'center' },
});
