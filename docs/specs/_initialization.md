# TLC Initialization Snapshot — 29 de diciembre de 2026

- Repositorio LoloscarPrr/WeekFlow. Main 732b04d7, base de integración a8756898 de la PR 197, que contiene 195 y 196. La PR 193, 1df5ec38, se estudia como antecedente. Superpone cambios anteriores a la versión de fuerza.
- WeekFlow 0.5.50, Expo 57, com.weekflow.app. Última prueba firmada comprobada 277, versionCode 100277. La numeración interna la asigna el flujo de Android. La versión 0.2.2 del README es histórica.
- AGENTS.md, guía de trabajo y Blueprint Maestro v4.0 revisados. Consolidar el entrenador guiado, sus pausas y descansos antes de ampliar otros pilares. Rigen WF-MOVE-006, 010, 011, 012, 015, 016 y 017 junto con la auditoría de preferencias del 26 de diciembre.
- Base PASS. Quality 582 y las dos comprobaciones de seguridad de la PR 197. Reloj, equipo y compatibilidad comprobados en Node 24. Base FAIL. El controlador sigue usando el tiempo de pared al salir sin pausar. La auditoría registra 130 s en vez de 10 s.
- Afecta a la pantalla y al controlador de Move, los puntos de recuperación locales y el historial. Asistente comprueba si hay una sesión activa. La restauración de horarios protege ambas claves. Se mantienen esos contratos.
- Compilación firmada de la PR 197 NOT RUN. Teléfono físico y emulador local UNAVAILABLE. Copia parcial contrastada con GitHub. El cierre del proceso sin notificación de Android solo permite recuperar el último tiempo confirmado.
- Próximo alcance WF-MOVE-018. Detener el reloj al salir de Move y recuperar el entrenamiento en pausa. Candidato de prueba 0.5.51.
