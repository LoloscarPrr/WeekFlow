import { useCallback, useMemo, useState } from 'react';
import { useFocusedCalendarRefresh } from '@/src/presentation/layout/useFocusedCalendarRefresh';
import { getRestView } from '@/src/application/useCases/getRestView';
import { loadDayState, loadWeekState, loadWeekStateForOffset, loadPreviousWeekState } from '@/src/state/persistence';

export function useRestController() {
  const [dayState, setDayState] = useState(() => loadDayState());
  const [weekState, setWeekState] = useState(() => loadWeekState());
  const [nextWeek, setNextWeek] = useState(() => loadWeekStateForOffset(1));
  const [previousWeek, setPreviousWeek] = useState(() => loadPreviousWeekState());
  const [now, setNow] = useState(() => new Date());

  const refreshRest = useCallback(() => {
    setDayState(loadDayState());
    setWeekState(loadWeekState());
    setNextWeek(loadWeekStateForOffset(1));
    setPreviousWeek(loadPreviousWeekState());
    setNow(new Date());
  }, []);

  useFocusedCalendarRefresh(refreshRest, setNow);

  const view = useMemo(
    () => getRestView(dayState, weekState, now, nextWeek, previousWeek),
    [dayState, now, weekState, nextWeek, previousWeek],
  );

  return {
    view,
    refreshRest,
  };
}
