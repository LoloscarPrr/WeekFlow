import { useCallback, useRef, useState } from 'react';
import { reloadAppAsync } from 'expo';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Alert,
  Modal,
  Platform,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { exportAndroidBackup } from '@/src/data/backup/exportBackup';
import { reviewAndroidBackup } from '@/src/data/backup/reviewBackup';
import { encryptLocalBackup, decryptLocalBackup, MAX_ENCRYPTED_BACKUP_CHARS } from '@/src/data/backup/encryptedBackup';
import { prepareCoreRestore, prepareCheckpointDiscard, prepareCheckpointUndo, RESTORE_CHECKPOINT_KEY } from '@/src/data/backup/coreRestore';
import { executePreparedRestore, executePreparedUndo, type RestoreOutcome } from '@/src/data/backup/restoreFlow';
import { sqliteStateStore } from '@/src/data/local/sqlite/SQLiteStateStore';
import { syncLivePlanReminders } from '@/src/services/notifications';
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
  const active = useRef(false);
  const preparedRef = useRef<ReturnType<typeof prepareCoreRestore> | null>(null);
  const [eligible, setEligible] = useState(false);
  const [checkpointAvailable, setCheckpointAvailable] = useState(false);
  const [committed, setCommitted] = useState(false);
  const [reloadReady, setReloadReady] = useState(false);
  const [remindersPending, setRemindersPending] = useState(false);
  const [restartError, setRestartError] = useState(false);
  const refreshCheckpoint = useCallback(() => {
    try { setCheckpointAvailable(sqliteStateStore.readRaw(RESTORE_CHECKPOINT_KEY) !== null); }
    catch { setCheckpointAvailable(false); }
  }, []);
  useFocusEffect(useCallback(() => {
    active.current = true;
    preparedRef.current = null;
    setEligible(false);
    setReviewSummary(null);
    refreshCheckpoint();
    return () => {
      active.current = false;
      preparedRef.current = null;
      passwordPlan.current = null;
      setPasswordTask(null);
      setPassword('');
      setRepeatPassword('');
    };
  }, [refreshCheckpoint]));
  const [backupBusy, setBackupBusy] = useState(false);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewSummary, setReviewSummary] = useState<{ createdAt: string; recordCount: number; version: number } | null>(null);
  const [backupFeedback, setBackupFeedback] = useState<string | null>(null);
  const backupSupported = Platform.OS === 'android' && Number(Platform.Version) >= 30;
  const [passwordTask, setPasswordTask] = useState<'save' | 'review' | 'restore' | null>(null);
  const [password, setPassword] = useState('');
  const [repeatPassword, setRepeatPassword] = useState('');
  const passwordPlan = useRef<ReturnType<typeof prepareCoreRestore> | null>(null);

  function closePassword() {
    setPasswordTask(null);
    setPassword('');
    setRepeatPassword('');
    passwordPlan.current = null;
  }

  function requestPassword(task: 'save' | 'review' | 'restore', plan?: ReturnType<typeof prepareCoreRestore>) {
    if (backupLock.current || !active.current || !backupSupported) return;
    closePassword();
    passwordPlan.current = plan ?? null;
    setPasswordTask(task);
  }

  function submitPassword() {
    if (!active.current || backupLock.current || !passwordTask || password.length < 12 || password.length > 256 ||
      (passwordTask !== 'review' && password !== repeatPassword)) return;
    const task = passwordTask;
    const secret = password;
    const plan = passwordPlan.current;
    closePassword();
    if (task === 'save') void saveBackup(secret);
    else if (task === 'review') void reviewBackup(secret);
    else if (plan) void runRestore(plan, secret);
  }

  async function saveBackup(secret: string) {
    if (backupLock.current || !active.current) return;
    backupLock.current = true;
    setBackupBusy(true);
    setBackupFeedback(null);
    setReviewSummary(null);
    preparedRef.current = null;
    setEligible(false);
    try {
      const result = await exportAndroidBackup(text => encryptLocalBackup(text, secret));
      setBackupFeedback(result.status === 'saved'
        ? 'Respaldo cifrado guardado y verificado. Conserva el archivo y recuerda tu contraseña.'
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

  async function reviewBackup(secret?: string) {
    if (backupLock.current || !backupSupported || !active.current) return;
    backupLock.current = true;
    setBackupBusy(true);
    setReviewBusy(true);
    setBackupFeedback(null);
    setReviewSummary(null);
    setEligible(false);
    preparedRef.current = null;
    try {
      const result = await reviewAndroidBackup(text => {
        if (!active.current) return;
        try { preparedRef.current = prepareCoreRestore(text, 'combined', sqliteStateStore); }
        catch { preparedRef.current = null; }
      }, secret === undefined ? undefined : {
        maxBytes: MAX_ENCRYPTED_BACKUP_CHARS,
        maxChars: MAX_ENCRYPTED_BACKUP_CHARS,
        decode: text => decryptLocalBackup(text, secret),
      });
      if (!active.current) return;
      if (result.status === 'preview') {
        const { createdAt, recordCount, version } = result.preview;
        setReviewSummary({ createdAt, recordCount, version });
        const plan = preparedRef.current;
        setEligible(plan !== null);
        setBackupFeedback(plan ? 'Respaldo compatible con los datos y la semana actuales. Revisa antes de restaurar.' : 'Formato reconocido, pero no es posible restaurarlo en el contexto actual. Revisa la fecha, los registros activos o la copia pendiente de reversión.');
      } else {
        setBackupFeedback(result.status === 'cancelled' ? 'Revisión cancelada.'
          : result.status === 'too-large' ? 'No se pudo comprobar un tamaño de archivo compatible.'
          : result.status === 'invalid' ? 'Archivo incompatible, alterado o contraseña incorrecta.'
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

  function showOutcome(result: RestoreOutcome) {
    if (result.status === 'applied' || result.status === 'undone') {
      preparedRef.current = null;
      setEligible(false);
      setReviewSummary(null);
      setRemindersPending(result.remindersPending);
      setReloadReady(true);
      return;
    }
    setBackupFeedback(result.status === 'conflict'
      ? 'Los datos cambiaron. No se aplicó ninguna modificación. Revisa nuevamente.'
      : result.status === 'backup-failed'
      ? 'No se pudo guardar y verificar la copia previa. No se restauraron datos. Si quedó un archivo incompleto, elimínalo desde el gestor de archivos.'
      : result.status === 'cancelled'
      ? 'Operación cancelada. No se restauraron datos.'
      : 'No se pudo completar la operación. Revisa los registros activos y la fecha del respaldo.');
  }

  function beginCommitted() {
    setCommitted(true);
    setReloadReady(false);
    setRestartError(false);
  }

  async function runRestore(plan: ReturnType<typeof prepareCoreRestore>, secret?: string) {
    if (backupLock.current || !active.current || preparedRef.current !== plan) return;
    backupLock.current = true;
    setBackupBusy(true);
    setBackupFeedback(null);
    try {
      const result = await executePreparedRestore(plan, true, {
        stillActive: () => active.current && preparedRef.current === plan,
        exportBefore: () => secret === undefined
          ? Promise.resolve({ status: 'failed' as const })
          : exportAndroidBackup(text => encryptLocalBackup(text, secret)),
        reconcile: () => syncLivePlanReminders(),
        onCommitted: beginCommitted,
      });
      showOutcome(result);
    } finally {
      preparedRef.current = null;
      setEligible(false);
      refreshCheckpoint();
      backupLock.current = false;
      setBackupBusy(false);
    }
  }

  function confirmRestore() {
    const plan = preparedRef.current;
    if (!plan || backupLock.current || !active.current) return;
    Alert.alert('Restaurar respaldo',
      'Se reemplazarán los grupos incluidos del archivo. Verifica que sea tu respaldo. Los planes de Brain necesitarán reconfirmación y se conservará tu energía actual. Si existen datos que reemplazar, deberás guardar una copia previa. Después tendrás que reiniciar WeekFlow.',
      [{ text: 'Cancelar', style: 'cancel' }, { text: 'Restaurar', style: 'destructive', onPress: () => { if (plan.summary.existingGroups > 0) requestPassword('restore', plan); else void runRestore(plan); } }]);
  }

  function confirmUndo() {
    if (backupLock.current || !active.current) return;
    try {
      const undo = prepareCheckpointUndo(sqliteStateStore);
      if (!undo.available) { refreshCheckpoint(); return; }
      Alert.alert('Deshacer restauración',
        'Se recuperará la copia local anterior si los registros no han cambiado. Tendrás que reiniciar WeekFlow.',
        [{ text: 'Cancelar', style: 'cancel' }, { text: 'Deshacer', style: 'destructive', onPress: () => {
          if (backupLock.current || !active.current) return;
          backupLock.current = true;
          setBackupBusy(true);
          void executePreparedUndo(undo, true, { stillActive: () => active.current, reconcile: () => syncLivePlanReminders(), onCommitted: beginCommitted })
            .then(showOutcome).finally(() => {
              preparedRef.current = null;
              setEligible(false);
              refreshCheckpoint();
              backupLock.current = false;
              setBackupBusy(false);
            });
        } }]);
    } catch { setBackupFeedback('No se pudo comprobar la copia de reversión.'); }
  }

  function confirmDiscard() {
    if (backupLock.current || !active.current) return;
    try {
      const pending = prepareCheckpointDiscard(sqliteStateStore);
      if (!pending.available) { refreshCheckpoint(); return; }
      Alert.alert('Conservar datos restaurados',
        'Eliminarás solamente la copia de reversión interna. Ya no podrás deshacer esa restauración desde WeekFlow.',
        [{ text: 'Cancelar', style: 'cancel' }, { text: 'Aceptar definitivamente', style: 'destructive', onPress: () => {
          if (!active.current || backupLock.current) return;
          try {
            const result = pending.discard(true);
            setBackupFeedback(result === 'discarded' ? 'Datos actuales conservados. Copia de reversión eliminada.' : 'La copia cambió. No se eliminó nada.');
          } catch { setBackupFeedback('No se pudo eliminar la copia de reversión.'); }
          preparedRef.current = null;
          setEligible(false);
          refreshCheckpoint();
        } }]);
    } catch { setBackupFeedback('No se pudo comprobar la copia de reversión.'); }
  }

  async function restartAfterRestore() {
    if (!reloadReady) return;
    setRestartError(false);
    try { await reloadAppAsync('WeekFlow restore committed'); }
    catch { setRestartError(true); }
  }

  function confirmBackup() {
    if (backupLock.current || !backupSupported) return;
    requestPassword('save');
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
      <Modal visible={passwordTask !== null} animationType="fade" onRequestClose={closePassword}>
        <SafeAreaView style={styles.safe}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            <Text style={styles.title}>{passwordTask === 'review' ? 'Abrir respaldo cifrado' : passwordTask === 'restore' ? 'Proteger copia previa' : 'Proteger respaldo'}</Text>
            <Text style={styles.cardBody}>Usa una frase de al menos 12 caracteres. WeekFlow no guarda esta contraseña ni puede recuperarla. Conserva una copia segura; sin ella no podrás abrir el archivo. Un proveedor de almacenamiento puede sincronizar el archivo cifrado.</Text>
            <TextInput accessibilityLabel="Contraseña del respaldo" style={styles.passwordInput} value={password}
              onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="off" maxLength={256}
              placeholder="Contraseña" placeholderTextColor={colors.muted} />
            {passwordTask !== 'review' ? <TextInput accessibilityLabel="Repetir contraseña" style={styles.passwordInput}
              value={repeatPassword} onChangeText={setRepeatPassword} secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="off" maxLength={256}
              placeholder="Repetir contraseña" placeholderTextColor={colors.muted} /> : null}
            <Pressable accessibilityRole="button" disabled={password.length < 12 || (passwordTask !== 'review' && password !== repeatPassword)}
              style={[styles.backupButton, (password.length < 12 || (passwordTask !== 'review' && password !== repeatPassword)) && { opacity: 0.5 }]} onPress={submitPassword}>
              <Text style={styles.policyTitle}>Continuar</Text>
            </Pressable>
            <Pressable accessibilityRole="button" style={styles.backupButton} onPress={closePassword}><Text style={styles.policyTitle}>Cancelar</Text></Pressable>
          </ScrollView>
        </SafeAreaView>
      </Modal>
      <Modal visible={committed} animationType="fade" onRequestClose={() => {}}>
        <SafeAreaView style={[styles.safe, { justifyContent: 'center', padding: 24, gap: 16 }]}>
          <Text style={styles.title}>Datos guardados</Text>
          <Text style={styles.cardBody}>{reloadReady ? 'Reinicia WeekFlow para recargar la información.' : 'Actualizando los recordatorios…'}</Text>
          {remindersPending ? <Text style={styles.cardBody}>No se pudo completar la actualización de recordatorios. Compruébalos después de reiniciar.</Text> : null}
          {restartError ? <Text style={styles.cardBody}>Cierra completamente WeekFlow y vuelve a abrirlo para recargar tus datos.</Text> : null}
          <Pressable accessibilityRole="button" disabled={!reloadReady} style={[styles.backupButton,!reloadReady && { opacity: 0.5 }]} onPress={() => { void restartAfterRestore(); }}>
            <Text style={styles.policyTitle}>Reiniciar WeekFlow</Text>
          </Pressable>
        </SafeAreaView>
      </Modal>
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
            No incluye tu sesión ni permisos. Los nuevos respaldos se cifran con una contraseña propia. Los archivos antiguos sin cifrar siguen siendo legibles.
          </Text>
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: backupBusy || !backupSupported, busy: backupBusy }}
            disabled={backupBusy || !backupSupported} style={[styles.backupButton, (backupBusy || !backupSupported) && { opacity: 0.5 }]}
            onPress={confirmBackup}>
            <Text style={styles.policyTitle}>{backupBusy && !reviewBusy ? 'Protegiendo respaldo…' : 'Guardar respaldo cifrado'}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: backupBusy || !backupSupported, busy: reviewBusy }}
            disabled={backupBusy || !backupSupported} style={[styles.backupButton, (backupBusy || !backupSupported) && { opacity: 0.5 }]}
            onPress={() => requestPassword('review')}>
            <Text style={styles.policyTitle}>{reviewBusy ? 'Revisando archivo…' : 'Abrir respaldo cifrado'}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={backupBusy || !backupSupported} style={[styles.backupButton, (backupBusy || !backupSupported) && { opacity: 0.5 }]}
            onPress={() => Alert.alert('Respaldo antiguo sin cifrar', 'Este archivo contiene datos personales legibles. Úsalo solo si confías en su origen.',
              [{text:'Cancelar',style:'cancel'},{text:'Elegir archivo',onPress:()=>{void reviewBackup();}}])}>
            <Text style={styles.policyTitle}>Abrir respaldo antiguo</Text>
          </Pressable>
          {reviewSummary ? (
            <View style={styles.reviewSummary}>
              <Text accessibilityRole="header" style={styles.cardTitle}>Vista previa</Text>
              <Text style={styles.cardBody}>Creado: {new Date(reviewSummary.createdAt).toLocaleString()}</Text>
              <Text style={styles.cardBody}>Formato v{reviewSummary.version} · {reviewSummary.recordCount} grupos de registros</Text>
              <Text style={styles.cardBody}>No se ha modificado tu información.</Text>
            </View>
          ) : null}
          {eligible && reviewSummary ? (
            <Pressable accessibilityRole="button" disabled={backupBusy || !backupSupported}
              style={[styles.backupButton, backupBusy && { opacity: 0.5 }]} onPress={confirmRestore}>
              <Text style={styles.policyTitle}>Restaurar respaldo</Text>
            </Pressable>
          ) : <Text style={styles.cardBody}>Revisa un archivo compatible para habilitar la restauración.</Text>}
          {checkpointAvailable ? (
            <View style={styles.reviewSummary}>
              <Text style={styles.cardTitle}>Restauración pendiente de aceptación</Text>
              <Text style={styles.cardBody}>Puedes intentar deshacerla si los registros no han cambiado o conservar los datos actuales y eliminar la copia de reversión.</Text>
              <Pressable accessibilityRole="button" disabled={backupBusy} style={styles.backupButton} onPress={confirmUndo}>
                <Text style={styles.policyTitle}>Deshacer restauración</Text>
              </Pressable>
              <Pressable accessibilityRole="button" disabled={backupBusy} style={styles.backupButton} onPress={confirmDiscard}>
                <Text style={styles.policyTitle}>Conservar datos restaurados</Text>
              </Pressable>
            </View>
          ) : null}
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
  passwordInput: { minHeight: 52, borderWidth: 1, borderColor: colors.line, borderRadius: 14, color: colors.text, padding: 12, fontSize: 16, backgroundColor: colors.surface },
  reviewSummary: { marginTop: 12, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: colors.line },
  backupButton: { minHeight: 48, borderRadius: 14, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.blueStrong, marginTop: 14, padding: 12, alignItems: 'center', justifyContent: 'center' },
  policyCopy: { flex: 1 },
  policyTitle: { color: colors.text, fontWeight: '900', fontSize: 15 },
  policyMeta: { color: colors.muted, fontSize: 12, marginTop: 4 },
  arrow: { color: colors.blue, fontWeight: '900', fontSize: 22 },
});
