import { KeyboardAvoidingView, Platform, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Brand } from '@/src/components/Brand';
import { PillarTabs } from '@/src/components/PillarTabs';
import { RefreshableScrollView } from '@/src/components/AppRefresh';
import { MoveSaveNotice } from './MovePreferenceEdits';
import { MoveFeedback } from '@/src/move/MoveFeedback';
import { MovePlan } from '@/src/move/MovePlan';
import { moveStyles as styles } from '@/src/move/styles';
import type { MoveController } from '@/src/move/useMoveController';

export function MoveHome({ move }: { move: MoveController }) {
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <KeyboardAvoidingView
        style={styles.keyboardShell}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <RefreshableScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps={move.finished ? 'handled' : 'never'}
          keyboardDismissMode="on-drag"
        >
          <Brand />
          <PillarTabs active="move" />
          {move.finished ? <MoveFeedback move={move} /> : <MovePlan move={move} />}
        </RefreshableScrollView>
      </KeyboardAvoidingView>
      <MoveSaveNotice visible={move.savedNotice} />
    </SafeAreaView>
  );
}
