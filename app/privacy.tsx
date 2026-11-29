import { useRef, useState } from 'react';
import { router } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Alert,
  Platform,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { exportAndroidBackup } from '@/src/data/backup/exportBackup';
import { reviewAndroidBackup } from '@/src/data/backup/reviewBackup';
import { Brand } from '@/src/components/Brand';
import {
  crashReportingConsentEnabled,
  setCrashReportingConsent,
} from '@/src/privacy/crashReporting';
import {
  WEEKFLOW_PRIVACY_POLICY_UPDATED,
  WEEKFLOW_PRIVACY_POLICY_URL,
} from '@/src/privacy/policy';
import { colors } from '@/src/theme/colors';

export default function PrivacyScreen() {
  const insets = useSafeAreaInsets();
  const [reportingEnabled, setReportingEnabled] = useState(crashReportingConsentEnabled);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const backupLock = useRef(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewSummary, setReviewSummary] = useState<{ createdAt: string; recordCount: number; version: number } | null>(null);
  const [backupFeedback, setBackupFeedback] = useState<string | null>(null);
  const backupSupported = Platform.OS === 'android' && Number(Platform.Version) >= 30;

  async function saveBackup() {
    if (backupLock.current) return;
    backupLock.current = true;
    setBackupBusy(true);
    setBackupFeedback(null);
    setReviewSummary(null);
    try {
      const result = await exportAndroidBackup();
      setBackupFeedback(result.status === 'saved'
        ? 'Respaldo guardado y verificado. Conserva el archivo en un lugar seguro.'
        : result.status === 'cancelled' ? 'Exportación cancelada. Tus datos no cambiaron.'
        : result.status === 'partial' ? 'No se pudo verificar ni retirar el archivo incompleto. Elimínalo desde el gestor de archivos.'
        : result.status === 'unavailable' ? 'Exportación disponible en Android 11 o superior.'
        : 'No se pudo completar el respaldo. Tus datos locales no cambiaron.');
    } catch {
      setBackupFeedback('No se pudo completar el respaldo.');
    } finally {
      backupLock.current = false;
      setBackupBusy(false);
    }
  }

  async function reviewBackup() {
    if (backupLock.current || !backupSupported) return;
    backupLock.current = true;
    setBackupBusy(true);
    setReviewBusy(true);
    setBackupFeedback(null);
    setReviewSummary(null);
    try {
      const result = await reviewAndroidBackup();
      if (result.status === 'preview') {
        const { createdAt, recordCount, version } = result.preview;
        setReviewSummary({ createdAt, recordCount, version });
        setBackupFeedback('Formato reconocido. Aún falta validar cada registro para permitir la restauración.');
      } else {
        setBackupFeedback(result.status === 'cancelled' ? 'Revisión cancelada.'
          : result.status === 'too-large' ? 'No se pudo comprobar un tamaño de archivo compatible.'
          : result.status === 'invalid' ? 'El archivo no tiene un formato de respaldo compatible.'
          : result.status === 'cleanup-failed' ? 'No se pudo limpiar la copia temporal privada. No se restauraron datos.'
          : 'No se pudo revisar el archivo. Tus datos no cambiaron.');
      }
    } catch {
      setBackupFeedback('No se pudo revisar el archivo.');
    } finally {
      backupLock.current = false;
      setReviewBusy(false);
      setBackupBusy(false);
    }
  }

  function confirmBackup() {
    if (backupLock.current || !backupSupported) return;
    Alert.alert('Guardar respaldo sin cifrar',
      'El archivo contiene datos personales legibles. Elige una carpeta privada. Si seleccionas un proveedor de nube, este puede sincronizarlo. WeekFlow no podrá restaurar este archivo todavía.',
      [{ text: 'Cancelar', style: 'cancel' }, { text: 'Elegir carpeta', onPress: () => { void saveBackup(); } }]);
  }

  async function changeCrashReporting(enabled: boolean) {
    if (saving) return;
    setSaving(true);
    const result = await setCrashReportingConsent(enabled);
    setReportingEnabled(result.enabled);
    setFeedback(
      result.applied
        ? result.enabled
          ? 'Activado. Se enviarán únicamente informes técnicos de fallos.'
          : 'Desactivado. Los informes pendientes del teléfono fueron eliminados.'
        : 'La preferencia quedó guardada, pero no pudo aplicarse en este momento.',
    );
    setSaving(false);
  }

  async function openFullPolicy() {
    try {
      await Linking.openURL(WEEKFLOW_PRIVACY_POLICY_URL);
    } catch {
      Alert.alert('No se pudo abrir', 'Inténtalo nuevamente cuando tengas conexión.');
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: 100 + insets.bottom }]}
      >
        <View style={styles.top}>
          <Brand />
          <Pressable style={styles.back} onPress={() => router.back()}>
            <Text style={styles.backText}>Volver</Text>
          </Pressable>
        </View>

        <View style={styles.hero}>
          <Text style={styles.eyebrow}>PRIVACIDAD</Text>
          <Text style={styles.title}>Tus datos siguen siendo tuyos<Text style={styles.blue}>.</Text></Text>
          <Text style={styles.intro}>
            WeekFlow funciona principalmente en tu teléfono. La cuenta es opcional: tu identidad
            puede gestionarse con Firebase Authentication, mientras tu planificación sigue local en esta versión.
          </Text>
        </View>

        <PrivacyCard
          title="Guardado local"
          body="Jornadas, comidas, movimiento, descanso y preferencias se guardan en la base local de la app. Las imágenes que eliges para importar tu horario o revisar ingredientes se procesan localmente; WeekFlow no las envía a sus servidores ni guarda la foto de tu despensa."
        />

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Respaldo y restauración</Text>
          <Text style={styles.cardBody}>
            Guarda una copia de tus horarios, hábitos, preferencias e historiales disponibles.
            No incluye tu sesión ni permisos. El archivo no está cifrado.
          </Text>
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: backupBusy || !backupSupported, busy: backupBusy }}
            disabled={backupBusy || !backupSupported} style={[styles.backupButton, (backupBusy || !backupSupported) && { opacity: 0.5 }]}
            onPress={confirmBackup}>
            <Text style={styles.policyTitle}>{backupBusy && !reviewBusy ? 'Guardando respaldo…' : 'Guardar respaldo'}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: backupBusy || !backupSupported, busy: reviewBusy }}
            disabled={backupBusy || !backupSupported} style={[styles.backupButton, (backupBusy || !backupSupported) && { opacity: 0.5 }]}
            onPress={() => { void reviewBackup(); }}>
            <Text style={styles.policyTitle}>{reviewBusy ? 'Revisando archivo…' : 'Revisar archivo de respaldo'}</Text>
          </Pressable>
          {reviewSummary ? (
            <View style={styles.reviewSummary}>
              <Text accessibilityRole="header" style={styles.cardTitle}>Vista previa</Text>
              <Text style={styles.cardBody}>Creado: {new Date(reviewSummary.createdAt).toLocaleString()}</Text>
              <Text style={styles.cardBody}>Formato v{reviewSummary.version} · {reviewSummary.recordCount} grupos de registros</Text>
              <Text style={styles.cardBody}>No se ha modificado tu información.</Text>
            </View>
          ) : null}
          <Text style={styles.cardBody}>Restaurar respaldo: aún no disponible.</Text>
          {!backupSupported ? <Text style={styles.cardBody}>Disponible en Android 11 o superior.</Text> : null}
          {backupFeedback ? <Text accessibilityLiveRegion="polite" style={styles.feedback}>{backupFeedback}</Text> : null}
        </View>

        <PrivacyCard
          title="Cuenta opcional"
          body="Si creas una cuenta, Firebase Authentication procesa tu correo, un identificador de usuario y el nombre que elijas. La contraseña la gestiona Firebase y WeekFlow no la guarda en su base local. Esta versión todavía no sincroniza horarios ni registros con la cuenta."
        />

        <PrivacyCard
          title="Permisos con contexto"
          body="La cámara y el selector de imágenes se abren únicamente cuando tú eliges importar un horario o revisar ingredientes en Food. En Food, los candidatos detectados requieren tu confirmación antes de entrar a la despensa. Las notificaciones son recordatorios locales programados en tu dispositivo."
        />

        <View style={styles.card}>
          <View style={styles.switchRow}>
            <View style={styles.switchCopy}>
              <Text style={styles.cardTitle}>Informes de fallos</Text>
              <Text style={styles.cardBody}>
                Opcional. Al activarlos, Firebase Crashlytics recibe datos técnicos del fallo,
                versión de la app, modelo y sistema del dispositivo e identificadores de instalación.
                WeekFlow no adjunta deliberadamente tus horarios, fotos ni registros personales.
              </Text>
            </View>
            <Switch
              accessibilityLabel="Enviar informes técnicos de fallos"
              disabled={saving}
              value={reportingEnabled}
              onValueChange={changeCrashReporting}
              trackColor={{ false: '#34445D', true: colors.blueStrong }}
              thumbColor={reportingEnabled ? '#FFFFFF' : '#C7D1DF'}
            />
          </View>
          <Text style={styles.defaultOff}>
            {reportingEnabled ? 'ACTIVADO POR TI' : 'DESACTIVADO POR DEFECTO'}
          </Text>
          {feedback ? <Text style={styles.feedback}>{feedback}</Text> : null}
        </View>

        <PrivacyCard
          title="Sin venta ni publicidad"
          body="WeekFlow no vende tus datos ni contiene anuncios. Si usas una cuenta, Firebase Authentication actúa como proveedor técnico de identidad; si activas los informes de fallos, Firebase Crashlytics ayuda a diagnosticar errores."
        />

        <Pressable style={styles.policyButton} onPress={openFullPolicy}>
          <View style={styles.policyCopy}>
            <Text style={styles.policyTitle}>Política de privacidad completa</Text>
            <Text style={styles.policyMeta}>Actualizada el {WEEKFLOW_PRIVACY_POLICY_UPDATED}</Text>
          </View>
          <Text style={styles.arrow}>↗</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function PrivacyCard({ title, body }: { title: string; body: string }) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
      <Text style={styles.cardBody}>{body}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 22, gap: 12 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  back: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  backText: { color: colors.text, fontWeight: '800', fontSize: 13 },
  hero: { marginTop: 18, marginBottom: 2 },
  eyebrow: { color: '#76AFFF', fontWeight: '800', letterSpacing: 2.5, fontSize: 12 },
  title: { color: colors.text, fontWeight: '900', fontSize: 30, lineHeight: 36, marginTop: 6 },
  blue: { color: colors.blue },
  intro: { color: colors.muted, fontSize: 15, lineHeight: 22, marginTop: 10 },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 20,
    padding: 17,
  },
  cardTitle: { color: colors.text, fontWeight: '900', fontSize: 16 },
  cardBody: { color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: 7 },
  switchRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  switchCopy: { flex: 1 },
  defaultOff: {
    color: '#76AFFF',
    fontWeight: '900',
    fontSize: 11,
    letterSpacing: 1.3,
    marginTop: 14,
  },
  feedback: { color: colors.text, fontSize: 13, lineHeight: 19, marginTop: 7 },
  policyButton: {
    minHeight: 72,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.blueStrong,
    borderRadius: 20,
    paddingHorizontal: 17,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  reviewSummary: { marginTop: 12, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: colors.line },
  backupButton: { minHeight: 48, borderRadius: 14, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.blueStrong, marginTop: 14, padding: 12, alignItems: 'center', justifyContent: 'center' },
  policyCopy: { flex: 1 },
  policyTitle: { color: colors.text, fontWeight: '900', fontSize: 15 },
  policyMeta: { color: colors.muted, fontSize: 12, marginTop: 4 },
  arrow: { color: colors.blue, fontWeight: '900', fontSize: 22 },
});
