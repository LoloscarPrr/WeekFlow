# WF-MOVE-018 — Pausa y recuperación del entrenamiento

Status: VERIFYING · scope locked

Phase decision: NOW

La consolidación del entrenador exige un historial fiable. Al abandonar una serie o un descanso, el tiempo fuera de Move puede registrarse como entrenamiento. La sesión debe quedar en pausa hasta que el usuario pulse «Continuar».

## Alcance y aceptación

1. AC1. Al dejar la pantalla, bloquear el teléfono o pasar la app a segundo plano, congelar la sesión y la fase. Tras diez segundos de entrenamiento y dos minutos fuera, el historial debe guardar diez segundos. Los eventos repetidos y los temporizadores pendientes no pueden completar ni adelantar pasos.
2. AC2. Al volver o reiniciar, recuperar en pausa la misma rutina, fase, serie, sustituciones y vínculo semanal. Mantener las pausas manuales. Al continuar, contar solo el nuevo tiempo activo. Recuperar el último punto confirmado si el sistema cerró el proceso sin avisar. No inventar tiempo para datos antiguos.
3. AC3. Guardar sesión y fase juntas con las claves actuales. Ante un fallo impedir el avance, conservar el último punto y permitir reintentar. No regenerar una rutina inválida ni crear historial al descartarla. Mantener un reloj por segundo sin escribir en cada actualización. Limitar la pérdida de progreso ante cierre abrupto mediante puntos periódicos durante la actividad.
4. AC4. Conservar series manuales, intervalos, AMRAP, vista del descanso, preferencias y planificación. Verificar regresiones, tipos, exportación Android y APK de prueba firmado con el paquete actual y código creciente.
5. AC5. Probar en Android la actualización conservando datos, bloqueo, cambio de app, navegación interna y cierre del proceso en ejercicio y descanso. Verificar controles y tiempo en historial.

## Datos, interfaz y límites

Se permite una marca temporal opcional en el estado existente, compatible con sesiones anteriores. Sin migración, nuevas dependencias o cambios en generación, firma, notificaciones o permisos. Mostrar el estado de pausa y cómo continuar. Distinguir un reintento tras fallo de almacenamiento del descarte voluntario de una sesión incompleta. Se conserva la posibilidad de finalizar manualmente en pausa. La versión 0.5.51 reúne también el trabajo de guardado y restauración de WF-MOVE-017. Sin publicación en tienda ni fusión automática.

## Verificación prevista

Ejecutar simulaciones con reloj controlado, cambios de foco, interrupciones encadenadas, historial y reinicio con almacenamiento persistente. Incluir una escritura fallida y la llegada de un evento antiguo después de volver. Comprobar las pruebas de Move y la integración en GitHub. Separar lo verificado en software de la prueba física.
