import { useEffect, useState } from 'react';
import { router, Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { sqliteStateStore } from '@/src/data/local/sqlite/SQLiteStateStore';
import { BottomNav } from '@/src/components/BottomNav';
import { useAdaptiveLayout } from '@/src/presentation/layout/useAdaptiveLayout';
import { syncLivePlanReminders } from '@/src/services/notifications';
import { offerExactAlarmAccessIfNeeded } from '@/src/notifications/exactAlarmPermission';
import { shouldShowOnboarding } from '@/src/onboarding/persistence';
import { syncCrashReportingConsent } from '@/src/privacy/crashReporting';
import { colors } from '@/src/theme/colors';

export default function RootLayout() {
  const { isWide, stageMaxWidth } = useAdaptiveLayout();
  const pathname = usePathname();
  const [dataReady, setDataReady] = useState(() => sqliteStateStore.verifyIntegrity());
  const [onboardingRequired, setOnboardingRequired] = useState<boolean | null>(null);

  useEffect(() => {
    if (!dataReady) return;
    const required = shouldShowOnboarding();
    setOnboardingRequired(required);

    if (required && pathname !== '/onboarding') {
      router.replace('/onboarding');
      return;
    }

    if (!required && pathname === '/onboarding') {
      router.replace('/');
    }
  }, [pathname, dataReady]);

  useEffect(() => {
    if (dataReady) void syncCrashReportingConsent();
  }, [dataReady]);

  useEffect(() => {
    if (!dataReady || onboardingRequired !== false) return;

    // Ask once with an explanation. Only a deliberate tap opens special access.
    void offerExactAlarmAccessIfNeeded().catch((error) => {
      console.warn('Could not offer special alarm access', error);
    });

    void syncLivePlanReminders().catch((error) => {
      console.warn('Could not sync WeekFlow reminders', error);
    });

    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      if (!sqliteStateStore.verifyIntegrity()) {
        setDataReady(false);
        setOnboardingRequired(null);
        return;
      }
      void syncLivePlanReminders().catch((error) => {
        console.warn('Could not refresh WeekFlow reminders', error);
      });
    });

    return () => subscription.remove();
  }, [onboardingRequired, dataReady]);

  if (!dataReady) {
    return (
      <SafeAreaView style={styles.recovery}>
        <StatusBar style="light" />
        <Text accessibilityRole="header" style={styles.recoveryTitle}>Protección de tus datos</Text>
        <Text style={styles.recoveryCopy}>
          No pudimos verificar tus datos locales. WeekFlow ha detenido el acceso para evitar modificar información que podría estar dañada.
        </Text>
        <Text style={styles.recoveryCopy}>
          No desinstales la app ni borres su almacenamiento. Esta pantalla no elimina ni repara tus registros.
        </Text>
        <Pressable accessibilityRole="button" style={styles.retry}
          onPress={() => setDataReady(sqliteStateStore.verifyIntegrity())}>
          <Text style={styles.retryText}>Volver a verificar</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <View style={styles.content}>
        <View style={[styles.screenStage, isWide && { maxWidth: stageMaxWidth }]}>
          <Stack screenOptions={{ headerShown: false, animation: 'none' }} />
        </View>
      </View>

      {onboardingRequired === false && pathname !== '/onboarding' ? (
        <View style={styles.navLayer}>
          <BottomNav />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  recovery: { flex: 1, backgroundColor: colors.bg, justifyContent: 'center', padding: 24, gap: 18 },
  recoveryTitle: { color: '#FFFFFF', fontSize: 24, fontWeight: '700' },
  recoveryCopy: { color: '#D4DCE8', fontSize: 16, lineHeight: 24 },
  retry: { borderWidth: 1, borderColor: '#D4DCE8', borderRadius: 12, padding: 16, alignItems: 'center' },
  retryText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
  content: { flex: 1, alignItems: 'center' },
  screenStage: { flex: 1, width: '100%' },
  navLayer: {
    zIndex: 20,
  },
});
