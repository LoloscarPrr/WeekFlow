const fs = require('fs');

const layout = fs.readFileSync('app/_layout.tsx', 'utf8');
const screen = fs.readFileSync('app/onboarding.tsx', 'utf8');
const persistence = fs.readFileSync('src/onboarding/persistence.ts', 'utf8');

function ok(value, message) {
  if (!value) throw new Error(message);
}

ok(layout.includes("shouldShowOnboarding"), 'RootLayout debe evaluar onboarding');
ok(layout.includes("router.replace('/onboarding')"), 'RootLayout debe redirigir instalaciones nuevas');
ok(layout.includes("onboardingRequired !== false"), 'recordatorios deben esperar resolución del onboarding');
ok(layout.includes("pathname !== '/onboarding'"), 'BottomNav debe ocultarse durante onboarding');

ok(screen.includes('Tu semana. Tu ritmo. Tu equilibrio.'), 'onboarding conserva identidad WeekFlow');
ok(screen.includes('Configurar mi semana'), 'onboarding ofrece Semana como siguiente paso');
ok(screen.includes('Configurar más tarde') && screen.includes('Entrar a WeekFlow sin configurar turnos'), 'onboarding permite continuar sin configurar ahora');
ok(screen.includes('No necesitas crear una cuenta'), 'cuenta no puede ser muro de entrada');
ok(!screen.includes('requestPermissionsAsync'), 'onboarding no debe pedir permisos de notificación');

ok(persistence.includes("ONBOARDING_STATE_KEY = 'onboarding-state'"), 'estado usa key/value existente');
ok(persistence.includes("loadMoveHistory().length"), 'migración reconoce uso Move');
ok(persistence.includes("loadFoodHistory().length"), 'migración reconoce uso Food');
ok(persistence.includes("loadHabitsState().habits.length"), 'migración reconoce hábitos');
ok(persistence.includes('USER_PROFILE_KEY') && persistence.includes('...current, name'), 'nombre reutiliza UserProfile existente');
ok(persistence.includes('sqliteStateStore.writeBatch(['), 'perfil y finalización en una sola transacción');
ok(screen.includes('if (finishing.current) return'), 'pulsaciones repetidas no vuelven a finalizar');
ok(screen.includes('No se pudo guardar la configuración'), 'fallo de guardado no navega a inicio');
ok(screen.includes('KeyboardAwareScrollView'), 'campo visible con teclado');
ok(screen.includes('¿Cómo quieres que te llamemos? (opcional)'), 'nombre realmente opcional');

console.log('Onboarding structure tests passed.');
