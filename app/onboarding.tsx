import { useRef, useState } from 'react';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Brand } from '@/src/components/Brand';
import { KeyboardAwareScrollView, KeyboardAwareTextInput as TextInput } from '@/src/components/KeyboardAwareScrollView';
import { cleanOnboardingName } from '@/src/onboarding/core';
import { completeOnboarding } from '@/src/onboarding/persistence';
import { loadUserProfile } from '@/src/state/persistence';
import { colors } from '@/src/theme/colors';

export default function OnboardingScreen() {
  const [name, setName] = useState(() => loadUserProfile().name);

  const finishing = useRef(false);
  const [saving, setSaving] = useState(false);

  function finish(next: 'week' | 'later') {
    if (finishing.current) return;
    finishing.current = true;
    setSaving(true);
    try {
      completeOnboarding(next, cleanOnboardingName(name));
    } catch {
      finishing.current = false;
      setSaving(false);
      Alert.alert('No se pudo guardar la configuración', 'Tus datos anteriores no se modificaron. Puedes volver a intentarlo.');
      return;
    }
    router.replace(next === 'week' ? '/week' : '/');
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <KeyboardAwareScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        >
          <Brand />

          <View style={styles.hero}>
            <Text style={styles.eyebrow}>BIENVENIDO A WEEKFLOW</Text>
            <Text accessibilityRole="header" style={styles.title}>Tu semana. Tu ritmo. Tu equilibrio.</Text>
            <Text style={styles.copy}>Organiza tus turnos y actividades, con sugerencias que se adaptan a tu horario y energía.</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>¿Cómo quieres que te llamemos? (opcional)</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              maxLength={60}
              placeholder="Tu nombre"
              placeholderTextColor="#65758D"
              style={styles.input}
              returnKeyType="done"
              autoCapitalize="words"
              accessibilityLabel="Tu nombre"
            />
            <Text style={styles.hint}>No necesitas crear una cuenta. Tu nombre y planificación se guardan en este dispositivo.</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Configura tu horario</Text>
            <Text style={styles.copy}>Puedes revisar tus turnos ahora o hacerlo más adelante desde Semana. Si todavía no los configuras, revisa las sugerencias antes de seguirlas.</Text>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Configurar mi semana"
              accessibilityState={{ disabled: saving }}
              disabled={saving}
              style={styles.primary}
              onPress={() => finish('week')}
            >
              <Text style={styles.primaryText}>Configurar mi semana</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Entrar a WeekFlow sin configurar turnos"
              accessibilityState={{ disabled: saving }}
              disabled={saving}
              style={styles.secondary}
              onPress={() => finish('later')}
            >
              <Text style={styles.secondaryText}>Configurar más tarde</Text>
            </Pressable>
          </View>

        </KeyboardAwareScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  content: {
    flexGrow: 1,
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 28,
  },
  hero: { marginTop: 40, marginBottom: 24 },
  eyebrow: {
    color: '#76AFFF',
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 2.7,
  },
  title: {
    color: colors.text,
    fontSize: 34,
    lineHeight: 40,
    fontWeight: '900',
    marginTop: 10,
  },
  lead: {
    color: colors.muted,
    fontSize: 16,
    lineHeight: 24,
    marginTop: 14,
  },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 24,
    padding: 18,
    marginBottom: 14,
  },
  cardLabel: {
    color: '#76AFFF',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 2,
  },
  cardTitle: {
    color: colors.text,
    fontSize: 20,
    lineHeight: 25,
    fontWeight: '900',
    marginTop: 7,
  },
  copy: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
    marginTop: 8,
  },
  input: {
    minHeight: 50,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: '#2A4E7A',
    backgroundColor: colors.surface2,
    color: colors.text,
    fontSize: 16,
    paddingHorizontal: 14,
    marginTop: 14,
  },
  hint: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 9,
  },
  primary: {
    minHeight: 52,
    borderRadius: 16,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 18,
    paddingHorizontal: 16,
  },
  primaryText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
  },
  secondary: {
    minHeight: 50,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#31577F',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
    paddingHorizontal: 16,
  },
  secondaryText: {
    color: '#BDD8FF',
    fontSize: 14,
    fontWeight: '900',
  },
  footer: {
    color: '#7187A6',
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
    marginTop: 'auto',
    paddingTop: 14,
  },
});
