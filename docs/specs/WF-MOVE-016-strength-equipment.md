# WF-MOVE-016 — Fuerza y equipo convertible

Status: VERIFYING (scope locked)
Phase decision: NOW

El usuario no puede describir su equipo. El generador acepta movilidad como trabajo de fuerza y puede reducir media hora a un solo ejercicio tras aplicar descartes. Se corrige durante consolidación porque impide usar Move.

## Alcance y aceptación

1. Registrar dos pesos independientes de mancuerna, una kettlebell y el peso total real de una barra. Distinguir una barra aparte y un conector con dos montajes excluyentes. Conservar el antiguo peso por unidad y los descartes. No inventar el peso del conector.
2. Respetar equipo, unidades requeridas, nivel, energía, apoyos, áreas evitadas y descartes en la planificación, ejecución y sustitución. No mezclar los dos montajes. Mantener la recuperación.
3. En Fuerza priorizar cargas compatibles y patrones variados. Excluir el relleno de movilidad. Dar a las series de 30, 45 y 60 min un presupuesto verificable de trabajo y descansos, con tope de series. Evitar colapsar variantes y rotar según historial. No presentar un solo movimiento como una sesión completa.
4. Mostrar el equipo, montaje, duración estimada, lista real de ejercicios y series antes del inicio. Si faltan opciones, explicar qué ajustar y evitar iniciar o agendar una sesión inviable. No restaurar descartes de forma automática.
5. Conservar el paquete, firma, funciones ajenas a Move, historial y reanudación. Validar pruebas del motor, regresión, compilación y firma. Comprobar en teléfono la actualización, entrada de pesos, cambio de montaje y entrenamiento de 30 min cuando haya un dispositivo disponible.

El estado vive en las preferencias existentes. Quedan fuera migraciones destructivas, cálculo de cargas recomendadas, diagnóstico, rediseño de otros pilares y publicación en tiendas. Probar sin equipo, una unidad, pareja desigual, pareja igual, conector sin peso, ambos montajes, barra independiente, exclusiones extremas, perfil heredado y descanso.

## Verificación inicial

1. PASS. Pruebas de migración por unidad, número decimal, unidad única, unidades distintas, montajes y barra independiente en tests/move-strength-equipment.test.ts. Mismo almacenamiento normalizado.
2. PASS. Pruebas de exclusiones y sustitución para ambas configuraciones, cuatro formatos y tres duraciones. Adaptación, progresión y división semanal en verde.
3. PASS. El caso original queda bloqueado con 0 pasos. Al registrar el equipo quedan 5 movimientos distintos. Las pruebas suman el tiempo de cada paso y controlan el máximo de series.
4. PASS lógico. La vista se deriva de los mismos pasos que el inicio, conserva acciones de ajuste y bloquea los planes insuficientes. Se comprobó la selección semanal. Prueba táctil BLOCKED por falta de dispositivo físico.
5. BLOCKED parcial. Pendiente de CI y artefacto Android firmado. El dispositivo no está disponible para instalar y comprobar el flujo real.
