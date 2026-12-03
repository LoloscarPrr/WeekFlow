import { useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Brand } from '@/src/components/Brand';
import type { FoodRecipe } from '@/src/food/recipes';
import type { FoodRecipeMatch } from '@/src/food/recommendations';
import { colors } from '@/src/theme/colors';

export function FoodGuidedRecipe({
  recipe,
  onCancel,
  onComplete,
  match,
  onAddMissing,
  mode = 'eat',
  prepPortions,
}: {
  recipe: FoodRecipe;
  onCancel: () => void;
  onComplete: () => void;
  match?: FoodRecipeMatch | null;
  onAddMissing?: () => void;
  mode?: 'eat' | 'prep';
  prepPortions?: number;
}) {
  const [started, setStarted] = useState(false);
  const [step, setStep] = useState(0);
  const completed = useRef(false);
  const lastStep = step === recipe.steps.length - 1;
  const progress = started ? Math.round(((step + 1) / recipe.steps.length) * 100) : 0;
  const prepTarget = mode === 'prep' ? Math.max(recipe.portions, prepPortions ?? recipe.portions) : recipe.portions;
  const prepBatches = mode === 'prep' ? Math.max(1, Math.ceil(prepTarget / recipe.portions)) : 1;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.top}>
          <Brand />
          <Pressable accessibilityRole="button" onPress={() => {
            if (!started) { onCancel(); return; }
            Alert.alert('¿Salir de la receta?', 'No se guardará ninguna comida ni preparación.', [{ text: 'Continuar cocinando', style: 'cancel' }, { text: 'Salir', style: 'destructive', onPress: onCancel }]);
          }} style={styles.closeButton}>
            <Text style={styles.closeText}>Salir</Text>
          </Pressable>
        </View>

        <Text style={styles.eyebrow}>{mode === 'prep' ? 'FOOD · PREPARAR PARA DESPUÉS' : 'FOOD · COCINA CONMIGO'}</Text>
        <Text style={styles.icon}>{recipe.icon}</Text>
        <Text style={styles.title}>{recipe.title}</Text>
        <Text style={styles.meta}>
          {recipe.minutes} min · {mode === 'prep' ? prepTarget : recipe.portions} porción{(mode === 'prep' ? prepTarget : recipe.portions) === 1 ? '' : 'es'} · {recipe.difficulty}
        </Text>

        {!started ? (
          <>
            {mode === 'prep' ? (
              <View style={styles.prepNotice}>
                <Text style={styles.prepNoticeTitle}>PREP · {prepTarget} PORCIONES</Text>
                <Text style={styles.prepNoticeCopy}>
                  {prepBatches > 1
                    ? `Usa esta receta base en ${prepBatches} tandas para dejar ${prepTarget} porciones preparadas.`
                    : `Esta receta ya rinde ${recipe.portions} porciones. Al terminar quedarán guardadas en Prep.`}
                </Text>
              </View>
            ) : null}

            <Text style={styles.section}>INGREDIENTES</Text>
            <View style={styles.card}>
              {recipe.ingredients.map((item, index) => {
                const owned = match?.owned.some((ownedItem) => ownedItem.key === item.key) ?? false;
                const missing = match?.missing.some((missingItem) => missingItem.key === item.key) ?? false;
                return (
                  <View key={`${item.name}-${index}`} style={[styles.row, index === recipe.ingredients.length - 1 && styles.rowLast]}>
                    <Text style={[styles.bullet, owned && styles.bulletOwned, missing && styles.bulletMissing]}>
                      {owned ? '✓' : item.optional ? '○' : '•'}
                    </Text>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.ingredient}>{item.name}{item.optional ? ' · opcional' : ''}</Text>
                      <Text style={styles.amount}>{item.amount}</Text>
                    </View>
                  </View>
                );
              })}
            </View>

            {Boolean(match?.missing.length) && onAddMissing ? (
              <Pressable style={styles.shoppingButton} onPress={onAddMissing}>
                <Text style={styles.shoppingButtonText}>+ Agregar faltantes a compras</Text>
              </Pressable>
            ) : null}

            <Text style={styles.section}>SI TE FALTA ALGO</Text>
            <View style={styles.swapCard}>
              {recipe.substitutions.map((item, index) => (
                <Text key={`${item}-${index}`} style={styles.swap}>• {item}</Text>
              ))}
            </View>

            <Pressable style={styles.primary} onPress={() => setStarted(true)}>
              <Text style={styles.primaryText}>{mode === 'prep' ? 'Empezar preparación' : 'Empezar a cocinar'}</Text>
            </Pressable>
          </>
        ) : (
          <>
            <View style={styles.progressMeta}>
              <Text style={styles.progressLabel}>PASO {step + 1} DE {recipe.steps.length}</Text>
              <Text style={styles.progressPercent}>{progress}%</Text>
            </View>
            <View style={styles.track}><View style={[styles.fill, { width: `${progress}%` }]} /></View>

            <View style={styles.stepCard}>
              <Text style={styles.stepNumber}>{step + 1}</Text>
              <Text style={styles.stepText}>{recipe.steps[step]}</Text>
            </View>

            <View style={styles.actions}>
              <Pressable
                style={[styles.secondary, step === 0 && styles.disabled]}
                disabled={step === 0}
                onPress={() => setStep((value) => Math.max(0, value - 1))}
              >
                <Text style={styles.secondaryText}>Anterior</Text>
              </Pressable>
              <Pressable
                style={styles.primaryInline}
                onPress={() => {
                  if (lastStep) {
                    if (completed.current) return;
                    completed.current = true;
                    try { onComplete(); } catch { completed.current = false; Alert.alert('No se pudo guardar', 'Intenta nuevamente.'); }
                  } else setStep((value) => Math.min(recipe.steps.length - 1, value + 1));
                }}
              >
                <Text style={styles.primaryText}>
                  {lastStep ? (mode === 'prep' ? `Guardar ${prepTarget} porciones` : 'Listo, comí esto') : 'Siguiente'}
                </Text>
              </Pressable>
            </View>

            <Text style={styles.helper}>
              {mode === 'prep'
                ? 'Al finalizar, WeekFlow guardará las porciones como preparadas; no las registrará como comidas hasta que realmente consumas una.'
                : 'Registra la comida solo cuando realmente la hayas consumido.'}
            </Text>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 22, paddingBottom: 150 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  closeButton: { borderWidth: 1, borderColor: colors.line, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 9 },
  closeText: { color: colors.muted, fontSize: 12, fontWeight: '900' },
  eyebrow: { color: '#76AFFF', fontWeight: '800', letterSpacing: 3, fontSize: 12, marginTop: 28 },
  icon: { fontSize: 48, marginTop: 18 },
  title: { color: colors.text, fontSize: 36, lineHeight: 41, fontWeight: '900', marginTop: 8 },
  meta: { color: '#8FB6E5', fontSize: 13, fontWeight: '800', marginTop: 10 },
  section: { color: '#76AFFF', fontWeight: '800', letterSpacing: 3, fontSize: 12, marginTop: 28, marginBottom: 10 },
  prepNotice: { marginTop: 18, borderRadius: 18, borderWidth: 1, borderColor: '#347363', backgroundColor: '#153A31', padding: 14 },
  prepNoticeTitle: { color: '#8CE0C7', fontSize: 10, fontWeight: '900', letterSpacing: 1.5 },
  prepNoticeCopy: { color: '#B9DCD2', fontSize: 11, lineHeight: 17, marginTop: 5 },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 22, paddingHorizontal: 16 },
  row: { flexDirection: 'row', gap: 10, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.line },
  rowLast: { borderBottomWidth: 0 },
  bullet: { color: '#76AFFF', fontSize: 18, lineHeight: 21, width: 18, textAlign: 'center' },
  bulletOwned: { color: '#8CE0C7' },
  bulletMissing: { color: '#E5C779' },
  ingredient: { color: colors.text, fontWeight: '900', fontSize: 14 },
  amount: { color: colors.muted, fontSize: 12, marginTop: 3 },
  shoppingButton: { marginTop: 10, borderRadius: 14, borderWidth: 1, borderColor: '#356596', backgroundColor: '#112C4B', minHeight: 46, alignItems: 'center', justifyContent: 'center' },
  shoppingButtonText: { color: '#A9CEFA', fontSize: 12, fontWeight: '900' },
  swapCard: { backgroundColor: '#122A43', borderWidth: 1, borderColor: '#28577F', borderRadius: 20, padding: 16, gap: 8 },
  swap: { color: '#BFD2E8', fontSize: 13, lineHeight: 19 },
  primary: { marginTop: 24, backgroundColor: colors.blue, borderRadius: 17, minHeight: 52, alignItems: 'center', justifyContent: 'center' },
  primaryInline: { flex: 1, backgroundColor: colors.blue, borderRadius: 15, minHeight: 50, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: '#FFFFFF', fontSize: 14, fontWeight: '900' },
  progressMeta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 30 },
  progressLabel: { color: '#76AFFF', fontSize: 12, fontWeight: '900', letterSpacing: 2 },
  progressPercent: { color: '#8FB6E5', fontSize: 12, fontWeight: '900' },
  track: { height: 8, borderRadius: 999, overflow: 'hidden', backgroundColor: '#0B1B2D', marginTop: 10 },
  fill: { height: '100%', borderRadius: 999, backgroundColor: colors.blue },
  stepCard: { marginTop: 22, minHeight: 240, backgroundColor: colors.surface, borderWidth: 1, borderColor: '#2D5C8D', borderRadius: 26, padding: 22, justifyContent: 'center' },
  stepNumber: { color: '#76AFFF', fontSize: 13, fontWeight: '900', letterSpacing: 2 },
  stepText: { color: colors.text, fontSize: 24, lineHeight: 33, fontWeight: '900', marginTop: 14 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 18 },
  secondary: { flex: 1, minHeight: 50, borderWidth: 1, borderColor: colors.line, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { color: '#A9BED9', fontSize: 13, fontWeight: '900' },
  disabled: { opacity: 0.35 },
  helper: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 18 },
});
