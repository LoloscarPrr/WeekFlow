import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '@/src/theme/colors';

type PillarTab = 'move' | 'food' | 'rest';

export function PillarTabs({ active }: { active: PillarTab }) {
  return (
    <View style={styles.wrap}>
      <Pressable style={[styles.tab, active === 'move' && styles.tabActive]} accessibilityRole="tab" accessibilityState={{ selected: active === 'move' }} onPress={() => { if (active !== 'move') router.replace('/pillars'); }}>
        <Text style={[styles.text, active === 'move' && styles.textActive]}>Move</Text>
      </Pressable>
      <Pressable style={[styles.tab, active === 'food' && styles.tabActive]} accessibilityRole="tab" accessibilityState={{ selected: active === 'food' }} onPress={() => { if (active !== 'food') router.replace('/food'); }}>
        <Text style={[styles.text, active === 'food' && styles.textActive]}>Food</Text>
      </Pressable>
      <Pressable style={[styles.tab, active === 'rest' && styles.tabActive]} accessibilityRole="tab" accessibilityState={{ selected: active === 'rest' }} onPress={() => { if (active !== 'rest') router.replace('/rest'); }}>
        <Text style={[styles.text, active === 'rest' && styles.textActive]}>Rest</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    gap: 6,
    marginTop: 22,
    padding: 4,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  tab: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 12,
  },
  tabActive: {
    backgroundColor: '#173B69',
  },
  text: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '900',
  },
  textActive: {
    color: colors.text,
  },
});
