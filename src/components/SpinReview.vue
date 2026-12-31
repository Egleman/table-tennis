<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ArrowLeftRight, X, Play } from 'lucide-vue-next';
import type { ReceiverConfig, ServePreset, SimulationResult, SpinLevel } from '../physics/types';
import { simulateServeAndReturn } from '../physics/simulation';
import { BALL_RADIUS, TABLE_HALF_LENGTH, TABLE_HALF_WIDTH } from '../physics/impact';

const props = defineProps<{
  serve: ServePreset;
  sim: SimulationResult;
  receiver: ReceiverConfig;
  lang: 'ru' | 'en';
}>();
const level = defineModel<SpinLevel>('level', { required: true });
const yaw = defineModel<number>('yaw', { required: true });
const emit = defineEmits(['inspect', 'replay']);
const dialog = ref<HTMLDialogElement>();
const open = ref(false);
const ru = computed(() => props.lang === 'ru');
const levels = ['soft', 'normal', 'strong'] as const;
const labels = computed(() => ru.value ? ['Слабое','Обычное','Сильное'] : ['Light','Normal','Heavy']);
const contact = computed(() => props.sim.contact!);
const speed = computed(() => Math.round(Math.hypot(...Object.values(props.serve.startSpin)) / (2*Math.PI)));
const reference = computed(() => simulateServeAndReturn(props.serve, props.receiver, { omitSidespinAtReturn: true }));
const difference = computed(() => contact.value.velAfter.x - reference.value.contact!.velAfter.x);
const turn = computed(() => contact.value.spinBefore.y);
const surface = computed(() => turn.value * BALL_RADIUS * Math.cos(props.receiver.pitchDeg * Math.PI / 180));
const side = (v: number) => Math.abs(v) < .05 ? '·' : v > 0 ? '→' : '←';
const direction = (v: number) => v > 0 ? (ru.value ? 'вправо' : 'right') : (ru.value ? 'влево' : 'left');
const units = computed(() => ru.value ? 'м/с' : 'm/s');
const spinUnits = computed(() => ru.value ? 'об/с' : 'rps');
const explanation = computed(() => {
  const d = difference.value;
  if (Math.abs(d) < .05) return ru.value
    ? 'Боковое вращение почти не меняет направление отскока. Попробуйте два маятника с одинаковым углом ракетки.'
    : 'Sidespin barely changes this rebound. Compare the two pendulum serves at the same racket angle.';
  return ru.value
    ? `В точке касания вращение ведёт поверхность мяча ${direction(surface.value)}. Трение противодействует скольжению. По сравнению с приёмом без бокового вращения мяч получает ещё ${Math.abs(d).toFixed(2)} м/с ${direction(d)}.`
    : `At contact, sidespin moves the ball surface ${direction(surface.value)}. Friction opposes slip. Compared with no sidespin, this adds ${Math.abs(d).toFixed(2)} m/s to the ${direction(d)}.`;
});

// Top view in court coordinates. Stop both curves at their first landing or net.
function path(sim: SimulationResult) {
  const end = sim.events.returnBounceTime ?? sim.events.netHitTime ?? sim.totalTime;
  const points = sim.samples.filter(s => s.t >= sim.events.contactTime! && s.t <= end);
  return points.map(s => [150 + 78*s.pos.x, 122 + 78*s.pos.z]);
}
const traces = computed(() => [path(reference.value), path(props.sim)]);
const x = TABLE_HALF_WIDTH * 78;
const z = TABLE_HALF_LENGTH * 78;
watch(level, () => {
  emit(open.value ? 'inspect' : 'replay');
}, {flush: 'post'});
function inspect() {
  open.value = true;
  emit('inspect');
  dialog.value?.showModal();
}
</script>

<template>
  <div class="review">
    <button class="why" @click="inspect">
      <ArrowLeftRight :size="15" /> {{ ru ? 'Почему так летит?' : 'Why this path?' }}
    </button>
    <label v-if="serve.id !== 'nospin'" class="strength">
      <span>{{ ru ? 'Вращение' : 'Spin' }}</span>
      <select v-model="level">
        <option v-for="(key,i) in levels" :key="key" :value="key">{{ labels[i] }}</option>
      </select>
      <b>{{ speed }} {{ spinUnits }}</b>
    </label>
    <dialog ref="dialog" aria-labelledby="spin-heading" @close="open = false">
      <template v-if="open">
        <header>
          <div>
            <small>{{ ru ? 'РАЗБОР ПРИЁМА · ВИД СВЕРХУ' : 'RETURN ANALYSIS · TOP VIEW' }}</small>
            <h2 id="spin-heading">{{ ru ? 'Как вращение меняет отскок' : 'How spin changes the rebound' }}</h2>
          </div>
          <button :aria-label="ru ? 'Закрыть' : 'Close'" @click="dialog?.close()"><X :size="19"/></button>
        </header>
        <div class="views">
          <section>
            <h3>{{ ru ? '1. Боковое при контакте' : '1. Sidespin at contact' }}</h3>
            <svg viewBox="0 0 300 244" aria-hidden="true">
              <defs>
                <radialGradient id="ball-light" cx="34%" cy="28%" r="74%">
                  <stop stop-color="white"/><stop offset="1" stop-color="#92a8bd"/>
                </radialGradient>
              </defs>
              <g :transform="'rotate('+yaw+' 150 113)'">
                <circle cx="150" cy="113" r="52" fill="url(#ball-light)"/>
                <g v-if="Math.abs(surface) >= .05" class="turn"
                   :style="{ animationDirection:turn > 0 ? 'reverse':'normal',animationDuration:Math.max(.9,350/Math.abs(turn))+'s' }">
                  <path d="M110 113a40 40 0 0 1 80 0 M190 113a40 40 0 0 1-80 0" fill="none" stroke="#146684" stroke-width="8" stroke-dasharray="53 11"/>
                  <circle cx="150" cy="73" r="6" fill="#ec6c31"/>
                </g>
                <text :transform="'rotate('+(-yaw)+' 150 113)'" x="150" y="118" fill="#101d30" font-size="15" font-weight="700">{{ Math.round(Math.abs(turn)/(2*Math.PI)) }} {{ spinUnits }}</text>
                <rect x="57" y="166" width="186" height="13" rx="5" fill="#38bdf8"/>
                <circle cx="150" cy="165" r="5" fill="white"/>
                <g v-if="Math.abs(surface) >= .05" :transform="'translate(150 165) scale('+Math.sign(surface)+' 1)'">
                  <path d="M6 0H82" stroke="#f87171" stroke-width="5"/><path d="M88 0 73 -9V9Z" fill="#f87171"/>
                </g>
              </g>
              <g v-if="Math.abs(difference) >= .05" :transform="'translate(150 37) scale('+Math.sign(difference)+' 1)'">
                <path d="M-50 0H50" stroke="#fbbf24" stroke-width="5"/><path d="M58 0 42 -10V10Z" fill="#fbbf24"/>
              </g>
              <text x="150" y="18" fill="#fbbf24">{{ ru ? 'Вклад вращения в отскок' : 'Sidespin effect on rebound' }}</text>
              <text x="150" y="232" fill="#fca5a5">{{ ru ? 'Движение поверхности' : 'Surface motion' }} {{ side(surface) }}</text>
            </svg>
          </section>
          <section>
            <h3>{{ ru ? '2. Полёт после приёма' : '2. Return flight' }}</h3>
            <svg viewBox="0 0 300 244" aria-hidden="true">
              <rect :x="150-x" :y="122-z" :width="2*x" :height="2*z" fill="#103b77" stroke="#bfdbfe"/>
              <path d="M150 15V229" stroke="#6392bd"/>
              <path d="M80 122H220" stroke="#e0f2fe" stroke-width="3"/>
              <g v-for="(pts,i) in traces" :key="i" :color="i ? '#fbbf24' : '#cbd5e1'">
                <polyline :points="pts.join(' ')" fill="none" stroke="currentColor" :stroke-width="i ? 3.5:2.5" :stroke-dasharray="i ? undefined : '5 4'"/>
                <circle v-if="pts.length" :cx="pts[pts.length-1][0]" :cy="pts[pts.length-1][1]" r="4" fill="currentColor"/>
              </g>
              <circle :cx="150+78*contact.pos.x" :cy="122+78*contact.pos.z" r="5" fill="#38bdf8" stroke="white"/>
              <text x="42" y="226" fill="#7dd3fc">{{ ru ? 'Вы' : 'You' }}</text>
            </svg>
            <div class="key"><span>{{ ru ? 'С боковым' : 'Sidespin' }}</span><span>{{ ru ? 'Без бокового' : 'No sidespin' }}</span></div>
          </section>
        </div>
        <label v-if="serve.id !== 'nospin'" class="strength">
          {{ ru ? 'Вращение при подаче' : 'Serve spin' }}
          <select v-model="level">
            <option v-for="(key,i) in levels" :key="key" :value="key">{{ labels[i] }}</option>
          </select>
          <b>{{ speed }} {{ spinUnits }}</b>
        </label>
        <p>{{ explanation }}</p>
        <div class="controls">
          <label>{{ ru ? 'Поворот ракетки' : 'Racket yaw' }} <b>{{ yaw }}°</b>
            <input v-model.number="yaw" type="range" min="-45" max="45" />
          </label>
          <button @click="yaw = 0">0°</button>
          <button class="why" @click="dialog?.close(); emit('replay')"><Play :size="14"/>{{ ru ? 'Повторить' : 'Replay' }}</button>
        </div>
        <footer>{{ ru ? 'Пунктир показывает тот же приём, если убрать только боковое вращение в момент касания. Вращение показано замедленно.' : 'The dashed line removes only sidespin at contact. Rotation is shown in slow motion.' }}</footer>
      </template>
    </dialog>
  </div>
</template>

<style scoped>
.review {position:absolute; left:12px; bottom:52px; display:flex; flex-direction:column; gap:5px; align-items:flex-start; font-size:12px}
button,.strength {display:flex; align-items:center; gap:7px; color:#d5e2ef; font-size:inherit; border:1px solid #334155; border-radius:8px; background:#0f192bf5; padding:7px 10px}
button.why {color:#b9e8ff; background:#0d2b41; border-color:#275675; font-weight:600}
button:hover {border-color:#7dd3fc}
.strength {padding:4px 8px; color:#abbad0}
select {font:inherit; border:0; border-radius:4px; background:#1e3550; color:white; padding:3px}
b {color:#7dd3fc; font-variant-numeric:tabular-nums}
dialog {width:min(670px,96vw); max-height:94dvh; padding:20px; background:#101a2b; color:#e7f2ff; border:1px solid #334764; border-radius:18px; font-size:14px}
dialog::backdrop {background:#020712af}
header,.controls,.key {display:flex; align-items:center; justify-content:space-between; gap:10px}
header {margin-bottom:16px}
small {font-size:10px; font-weight:700; letter-spacing:1.2px; color:#7dd3fc}
h2 {font-size:20px; margin:4px 0 0}
.views {display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px}
section {padding:12px 6px; background:#09121f; border:1px solid #22314a; border-radius:12px}
svg:not(.lucide) {width:100%; display:block; text-anchor:middle; font-size:13px}
h3 {font-size:13px; margin:0 6px 6px}
.key {font-size:11px; justify-content:center; flex-wrap:wrap}
.key span:before {content:''; display:inline-block; width:15px; border-top:2px solid #fbbf24; margin:0 5px 3px 0}
.key span+span:before {border-top:2px dashed #cbd5e1}
dialog .strength {margin-top:12px; flex-wrap:wrap; font-size:12px}
p {line-height:1.55; margin:14px 0}
.controls label {display:flex; align-items:center; gap:8px; flex:1; flex-wrap:wrap}
input {flex:1; min-width:85px}
footer {margin-top:14px; color:#9fb1c8; font-size:12px; line-height:1.45}
.turn {transform-origin:150px 113px; animation:roll 1.8s linear infinite}
@keyframes roll {to {transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce) {.turn {animation:none}}
@media(max-width:900px){
  .review {left:8px; top:48px; bottom:auto; font-size:11px}
  .strength span {display:none}
  .strength {padding:2px 4px}
  .review>.why {padding:5px 7px}
}
@media(max-width:560px){
  dialog {padding:12px; font-size:13px}
  h2 {font-size:17px}
  .views {gap:4px}
  h3 {font-size:11px; min-height:28px}
  section {padding:8px 2px}
  svg:not(.lucide) {font-size:18px}
  .key {font-size:10px; gap:4px}
  .controls {flex-wrap:wrap}
  .controls label {flex-basis:100%}
}
</style>
