const fs = require('fs');
const path = require('path');
const assert = require('assert');

const root = path.resolve(__dirname, '..');
const garden = fs.readFileSync(path.join(root, 'app/garden.tsx'), 'utf8');
const habits = fs.readFileSync(path.join(root, 'app/habits.tsx'), 'utf8');
const summary = fs.readFileSync(path.join(root, 'src/garden/summary.ts'), 'utf8');
const categories = fs.readFileSync(path.join(root, 'src/habits/categories.ts'), 'utf8');
const persistence = fs.readFileSync(path.join(root, 'src/habits/persistence.ts'), 'utf8');

assert.match(garden, /Tu jardín esta semana/);
assert.match(garden, /TUS PILARES/);
assert.match(garden, /Hábitos flexibles/);
assert.match(garden, /router\.push\('\/habits'\)/);
assert.match(garden, /buildGardenPillars/);
assert.doesNotMatch(garden, /score global|porcentaje de vida|fallaste|perdiste|atrasad|deuda|racha perdida|streak/i);

// Responsive hierarchy: the title/arrow no longer share the horizontal row with the status chip.
assert.match(garden, /styles\.pillarHeader/);
assert.match(garden, /styles\.pillarMetaRow/);
assert.match(garden, /flexWrap: 'wrap'/);
assert.match(garden, /noData && styles\.pillarCardCompact/);
assert.match(garden, /pillarCardCompact: \{ minHeight: 82/);
assert.match(garden, /flexShrink: 0/);

for (const pillar of [
  'Descanso',
  'Alimentación',
  'Movimiento',
  'Relaciones',
  'Bienestar',
  'Hogar',
  'Responsabilidades',
  'Tiempo personal',
]) {
  assert.match(['Descanso', 'Alimentación', 'Movimiento'].includes(pillar) ? summary : categories, new RegExp(`title: '${pillar}'`));
}

assert.match(habits, /<Text style=\{styles.title\}>Hábitos<\/Text>/);
assert.match(habits, /Mini-versión \(opcional\)/);
assert.match(habits, /placeholder="Ej\. leer 2 páginas"/);
assert.match(habits, /maxLength=\{120\}/);
assert.match(habits, /Versión mini/);
assert.match(habits, /Deshacer/);
assert.match(habits, /KeyboardAwareScrollView/);
assert.match(habits, /KeyboardAwareTextInput as TextInput/);
assert.match(habits, /keyboardShouldPersistTaps="handled"/);
assert.match(habits, /keyboardDismissMode="on-drag"/);
assert.match(habits, /nextHabitPlanDates\(new Date\(\), 7\)/);
assert.match(habits, /'Elegir día'/);
assert.match(habits, /No cambia los horarios confirmados en Semana ni programa una alarma/);
assert.match(habits, /router\.push\('\/week'\)/);
assert.match(habits, /\[1, 2, 3, 4, 5, 6, 7\]/);
assert.doesNotMatch(summary, /Equilibrado|Necesita atención/);
assert.match(habits, /'Cambiar día'/);
assert.match(habits, /PRÓXIMA OCASIÓN/);
assert.doesNotMatch(habits, /Es una referencia, no una obligación/);
assert.match(habits, /Dejar flexible/);
assert.match(habits, /Hecho/);
assert.doesNotMatch(habits, /fallaste|perdiste|atrasad|deuda|racha perdida|streak/i);
assert.match(persistence, /HABITS_STATE_KEY = 'habits-state'/);
assert.match(persistence, /sqliteStateStore\.write/);

console.log('✓ Jardín mantiene títulos respirables en pantallas angostas y Hábitos conserva su flujo flexible');
