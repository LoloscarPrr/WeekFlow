import { router, usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAdaptiveLayout } from '@/src/presentation/layout/useAdaptiveLayout';
import { colors } from '@/src/theme/colors';
import { navigationArtwork } from './navigationArtwork';

const items = [
  { label: 'Ahora', icon: navigationArtwork.now, path: '/' },
  { label: 'Semana', icon: navigationArtwork.week, path: '/week' },
  { label: 'Pilares', icon: navigationArtwork.pillars, path: '/pillars' },
  { label: 'Jardín', icon: navigationArtwork.garden, path: '/garden' },
  { label: 'Asistente', icon: navigationArtwork.assistant, path: '/assistant' },
] as const;

export function BottomNav() {
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { isCompact, isWide, navMaxWidth } = useAdaptiveLayout();
  const [keyboardVisible, setKeyboardVisible] = useState(() => Keyboard.isVisible());

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  if (keyboardVisible) return null;

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.shell,
        isCompact && styles.shellCompact,
        { paddingBottom: Math.max(insets.bottom, 8) },
      ]}
    >
      <View style={[styles.wrap, isCompact && styles.wrapCompact, isWide && { maxWidth: navMaxWidth }]}> 
        {items.map((item) => {
          const active = item.path === '/'
            ? pathname === '/'
            : pathname === item.path
              || pathname.startsWith(`${item.path}/`)
              || (item.path === '/week' && pathname === '/import')
              || (item.path === '/garden' && pathname === '/habits')
              || (item.path === '/assistant' && ['/privacy', '/account', '/notifications'].includes(pathname))
              || (item.path === '/pillars' && ['/food', '/food-library', '/food-shopping', '/food-prep', '/rest', '/move-library'].includes(pathname));
          return (
            <Pressable
              key={item.path}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={item.label}
              style={({ pressed }) => [styles.item, active && styles.itemActive, pressed && styles.itemPressed]}
              onPress={() => { if (pathname !== item.path) router.replace(item.path); }}
            >
              <Image
                accessible={false}
                importantForAccessibility="no"
                source={active ? item.icon.active : item.icon.inactive}
                resizeMode="contain"
                style={[styles.artwork, isCompact && styles.artworkCompact, !active && styles.artworkInactive]}
              />
              <Text style={[styles.label, isCompact && styles.labelCompact, active && styles.active]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    backgroundColor: 'transparent',
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  shellCompact: {
    paddingHorizontal: 4,
  },
  wrap: {
    width: '100%',
    flexDirection: 'row',
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 18,
    paddingVertical: 4,
    paddingHorizontal: 4,
  },
  wrapCompact: {
    borderRadius: 16,
    paddingVertical: 2,
    paddingHorizontal: 2,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    minWidth: 0,
    paddingVertical: 4,
    paddingHorizontal: 1,
    borderRadius: 12,
  },
  itemActive: { backgroundColor: colors.surface2 },
  itemPressed: { opacity: 0.75 },
  artwork: { width: 26, height: 26 },
  artworkCompact: { width: 24, height: 24 },
  artworkInactive: { tintColor: colors.muted },
  label: { color: colors.muted, fontSize: 11, fontWeight: '700', marginTop: 2, textAlign: 'center' },
  labelCompact: { fontSize: 10 },
  active: { color: colors.blue },
});
