# WF-MOVE-017 — Preferencias de Move y compatibilidad de los respaldos

Status: VERIFYING · scope locked

Phase decision: NOW

La consolidación de Move requiere que los ajustes permanezcan guardados y se entiendan. En 0.5.50 se exportan campos que el validador de restauración rechaza. La interfaz guarda sin indicación y atribuye al equipo bloqueos por otros requisitos. El usuario necesita saber qué se conservó y por qué algunos ejercicios quedan fuera.

## Alcance y criterios de aceptación

1. Admitir en restauración de bienestar y combinada tanto equipo antiguo como la segunda mancuerna y el montaje de barra. Conservar valores exactos y descartes. Validar límites, decimales, montaje y claves desconocidas. Mantener confirmación, control de conflictos y deshacer.
2. En Move y Biblioteca, aplicar cambios sobre el estado vigente, conservar cambios consecutivos y mostrar confirmación únicamente tras comprobar la escritura. Ante error no mostrar éxito ni dejar el peso fallido en pantalla. Las búsquedas y filtros siguen siendo temporales. Revisar Semana y Asistente como vías adicionales de escritura.
3. La Biblioteca debe explicar el requisito real usando las mismas reglas del motor. Distinguir equipo, montaje, apoyos, nivel, zonas, impacto, descarte e intensidad del día. No habilitar ejercicios incompatibles. Clarificar recuentos y permitir revisar los descartes individuales. Mantener el restablecimiento bajo confirmación.
4. Verificar selección, generación y conservación con equipo de prueba, perfiles antiguos y sin definir, montajes mutuamente excluyentes y restricciones. Registrar controles automatizados y separar resultados pendientes en Android.

## Límites y verificación

Sin cambios a algoritmos de intensidad, requisitos de experiencia, identidades de rutina, esquema, claves locales, formato de archivo, cifrado, firma o publicación. La pausa de sesiones fuera de primer plano tiene su propia propuesta, PR 193. No incorporar esa rama durante este cambio.

Probar el ciclo exportar, preparar, confirmar, comparar con los valores originales y deshacer. Rechazar datos inválidos sin escritura. Simular fallos de persistencia y pulsaciones rápidas. Comparar las razones de cada bloqueo con las condiciones previas del catálogo. Ejecutar las comprobaciones de calidad, TypeScript, regresión y Metro. Ensayar en Android cuando haya dispositivo disponible.

## Verificación del candidato

1. PASS local. La configuración de referencia histórica, una actual sin pesas y una actual con conector superan el ciclo completo en ambos alcances. Valores iguales antes y después. Se añade la regresión en tests/sqlite-data-integrity.test.cjs.
2. PASS de revisión. Los dos editores comparten escritura con comparación y lectura posterior. Casos de conflicto y fallo inyectado en la prueba de SQLite. Prueba física BLOCKED por falta de dispositivo.
3. PASS local. En 138 movimientos, ocho perfiles y cuatro intensidades el motivo existe exactamente cuando la compatibilidad falla. Se comprueban por separado nivel, carga, montaje, apoyos, restricciones y descartes.
4. PASS local. Nueve suites funcionales y cinco de estructura. Ver el informe de la PR para la ejecución completa de CI. Validación nativa BLOCKED por falta de dispositivo.

Registro de cambios y pasos de verificación en docs/audits/2026-12-26-move.md.
