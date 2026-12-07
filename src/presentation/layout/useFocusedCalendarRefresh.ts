import { useCallback } from 'react';
import { useFocusEffect } from 'expo-router';
import { AppState } from 'react-native';
import { localDateKey } from '@/src/domain/services/calendarDate';

/** No database polling: reload on focus/resume or a changed local date/UTC offset. */
export function useFocusedCalendarRefresh(refresh: () => void, tick?: (now: Date) => void) {
  useFocusEffect(useCallback(() => {
    const signature = (now: Date) => localDateKey(now) + ':' + now.getTimezoneOffset();
    let observed = signature(new Date());
    const reload = () => {
      observed = signature(new Date());
      refresh();
    };
    reload();
    const timer = setInterval(() => {
      if (AppState.currentState !== 'active') return;
      const now = new Date();
      if (signature(now) !== observed) reload();
      else tick?.(now);
    }, 30_000);
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') reload();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [refresh, tick]));
}
