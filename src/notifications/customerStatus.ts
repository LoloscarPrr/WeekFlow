// Only report what the phone actually confirmed, never infer delivery.
export type CustomerReminderSnapshot = {
  permissionGranted: boolean;
  channelEnabled: boolean | null;
  scheduledManagedCount: number;
};

export function customerReminderStatus(enabled: boolean, snapshot: CustomerReminderSnapshot | null): string {
  if (!snapshot) return enabled
    ? 'Recordatorios activados. Aún no pudimos comprobar el estado en tu teléfono.'
    : 'Recordatorios desactivados en tus preferencias. Aún no pudimos comprobar los avisos pendientes.';
  if (!enabled) return snapshot.scheduledManagedCount === 0
    ? 'Recordatorios desactivados.'
    : 'Desactivaste los recordatorios, pero aún hay avisos pendientes en el teléfono.';
  if (!snapshot.permissionGranted) return 'Permite las notificaciones en los ajustes de tu teléfono.';
  if (snapshot.channelEnabled === false) return 'Los avisos de WeekFlow están bloqueados o aún no disponibles en Android.';
  return snapshot.scheduledManagedCount > 0
    ? 'Hay recordatorios programados. Android puede retrasar su entrega.'
    : 'No hay recordatorios programados en este momento.';
}
