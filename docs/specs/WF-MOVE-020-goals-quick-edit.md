# WF-MOVE-020 — Objetivos múltiples y edición rápida de la rutina

Status: LOCKED
Phase decision: NOW — consolidar Move según Blueprint v4.0.

El perfil solo permite un objetivo y la previsualización no permite ajustar la rutina sin entrar a la biblioteca.

## Alcance y aceptación
- AC1. Seleccionar uno o varios objetivos de entrenamiento; nunca cero. Los objetivos se guardan en el perfil existente, con lectura de perfiles y respaldo anteriores. En selección múltiple se alternan objetivos por día, con objetivo del día visible. El foco explícito, restricciones, energía, nivel y equipo mantienen prioridad.
- AC2. Cambiar desde cada fila por una alternativa compatible del mismo patrón y tipo de prescripción, sin duplicar otro ejercicio. Permitir pulsaciones sucesivas y avisar si no existe alternativa. Quitar solo de esta rutina, no descartar de biblioteca. No dejar menos de dos ejercicios distintos. Soportar intervalos, series y circuitos; mantener tiempos coherentes y mostrar duración estimada real.
- AC3. Persistir el borrador SQLite para el mismo día, perfil, duración, intensidad, historial y selección semanal; invalidar al cambiar el contexto. Permitir restablecer. Iniciar exactamente la rutina visible, preservar recuperación y no alterar historial previo. El borrador es efímero, no forma parte del respaldo de bienestar.
- AC4. Pruebas de regresión de objetivos, alternancia, edición, compatibilidad, duración y restauración. CI y APK firmada con paquete/código actual. No fusionar sin validación.
- AC5. Prueba física de actualización sobre instalación previa y flujo táctil (pendiente de dispositivo).

## No objetivos
Sin cambios de permisos, firma, dependencias, calendario, biblioteca global ni publicación. No forzar un objetivo incompatible con restricciones actuales.
