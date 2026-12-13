import { View, Text, StyleSheet, Image } from 'react-native';
import { useAdaptiveLayout } from '@/src/presentation/layout/useAdaptiveLayout';
import { colors } from '@/src/theme/colors';

const OFFICIAL_ICON = require('../../assets/brand/weekflow-icon.webp');

export function Brand() {
  const { isCompact } = useAdaptiveLayout();
  return (
    <View style={styles.row}>
      <View style={[styles.logoFrame, isCompact && styles.logoCompact]}>
        <Image
          source={OFFICIAL_ICON}
          style={[styles.logo, isCompact && styles.logoCompact]}
          resizeMode="contain"
          accessible={false}
          importantForAccessibility="no"
        />
      </View>
      <View style={styles.wordmark}>
        <Text style={[styles.name, isCompact && styles.nameCompact]}>Week<Text style={styles.blue}>Flow</Text></Text>
        <Text style={[styles.sub, isCompact && styles.subCompact]}>Flujo & Equilibrio</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logoFrame: {
    width: 72,
    height: 72,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logo: {
    width: 72,
    height: 72,
  },
  logoCompact: { width: 56, height: 56 },
  wordmark: { flexShrink: 1, minWidth: 0 },
  nameCompact: { fontSize: 24 },
  subCompact: { fontSize: 13 },
  name: { color: colors.text, fontSize: 28, fontWeight: '800' },
  blue: { color: colors.blue },
  sub: { color: colors.muted, fontSize: 15, marginTop: -2 },
});
