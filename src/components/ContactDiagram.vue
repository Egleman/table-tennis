<script setup lang="ts">
import { computed, ref } from 'vue';
import type { SimulationResult } from '../physics/types';

const props = defineProps<{
  pitchDeg: number;
  yawDeg: number;
  forwardSpeed: number;
  verticalBrush: number;
  sim: SimulationResult;
  lang?: 'ru' | 'en';
}>();

const emit = defineEmits<{
  'update:pitchDeg': [value: number];
  'update:yawDeg': [value: number];
}>();

const sideSvgRef = ref<SVGSVGElement | null>(null);
const topSvgRef = ref<SVGSVGElement | null>(null);
const draggingMode = ref<'pitch' | 'yaw' | null>(null);

const SIDE_CX = 104;
const SIDE_CY = 62;
const TOP_CX = 75;
const TOP_CY = 80;

// Side view (Z right -> receiver on right, Y up)
const sideRacketLine = computed(() => {
  const rad = (props.pitchDeg * Math.PI) / 180;
  const len = 34;
  const dx = Math.sin(rad) * len;
  const dy = -Math.cos(rad) * len;
  return {
    x1: SIDE_CX - dx,
    y1: SIDE_CY - dy,
    x2: SIDE_CX + dx,
    y2: SIDE_CY + dy,
  };
});

const sideNormalArrow = computed(() => {
  const rad = (props.pitchDeg * Math.PI) / 180;
  return {
    x1: SIDE_CX,
    y1: SIDE_CY,
    x2: SIDE_CX - Math.cos(rad) * 46,
    y2: SIDE_CY - Math.sin(rad) * 46,
  };
});

const spinX = computed(() => props.sim.contact?.spinBefore.x ?? 0);
const spinY = computed(() => props.sim.contact?.spinBefore.y ?? 0);

// Top view (X right = receiver's right, Z down = toward receiver)
const topRacketLine = computed(() => {
  const rad = (props.yawDeg * Math.PI) / 180;
  const len = 32;
  const dx = Math.cos(rad) * len;
  const dy = Math.sin(rad) * len;
  return {
    x1: TOP_CX - dx,
    y1: TOP_CY - dy,
    x2: TOP_CX + dx,
    y2: TOP_CY + dy,
  };
});

const topNormalArrow = computed(() => {
  const rad = (props.yawDeg * Math.PI) / 180;
  return {
    x1: TOP_CX,
    y1: TOP_CY,
    x2: TOP_CX + Math.sin(rad) * 44,
    y2: TOP_CY - Math.cos(rad) * 44,
  };
});

const sideSwingArrow = computed(() => {
  const sp = Math.hypot(props.forwardSpeed, props.verticalBrush);
  if (sp < 0.15) return null;
  const len = Math.min(44, 14 + sp * 10);
  const dx = -(props.forwardSpeed / sp) * len; // -X in SVG is forward toward opponent
  const dy = -(props.verticalBrush / sp) * len; // -Y in SVG is upward
  return {
    x1: SIDE_CX,
    y1: SIDE_CY,
    x2: SIDE_CX + dx,
    y2: SIDE_CY + dy,
  };
});

const sideDeflectY = computed(() => {
  const dy = props.sim.contact?.spinDeflection.y ?? 0;
  return Math.max(-36, Math.min(36, -dy * 18));
});

const topDeflectX = computed(() => {
  const dx = props.sim.contact?.spinDeflection.x ?? 0;
  return Math.max(-36, Math.min(36, dx * 18));
});

function clientToSvg(svg: SVGSVGElement, clientX: number, clientY: number) {
  const rect = svg.getBoundingClientRect();
  return {
    x: ((clientX - rect.left) / rect.width) * 150,
    y: ((clientY - rect.top) / rect.height) * 120,
  };
}

function updatePitchFromEvent(e: PointerEvent) {
  if (!sideSvgRef.value) return;
  const pt = clientToSvg(sideSvgRef.value, e.clientX, e.clientY);
  // Vector from racket center toward opponent (-X in SVG) and up (-Y in SVG)
  const dx = SIDE_CX - pt.x;
  const dy = SIDE_CY - pt.y;
  const deg = Math.round((Math.atan2(dy, Math.max(8, dx)) * 180) / Math.PI);
  emit('update:pitchDeg', Math.max(-45, Math.min(55, deg)));
}

function updateYawFromEvent(e: PointerEvent) {
  if (!topSvgRef.value) return;
  const pt = clientToSvg(topSvgRef.value, e.clientX, e.clientY);
  // Vector from racket center upward (-Y in SVG) and right (+X in SVG)
  const dx = pt.x - TOP_CX;
  const dy = TOP_CY - pt.y;
  const deg = Math.round((Math.atan2(dx, Math.max(8, dy)) * 180) / Math.PI);
  emit('update:yawDeg', Math.max(-45, Math.min(45, deg)));
}

function onSideDown(e: PointerEvent) {
  draggingMode.value = 'pitch';
  (e.currentTarget as Element).setPointerCapture(e.pointerId);
  updatePitchFromEvent(e);
}

function onSideMove(e: PointerEvent) {
  if (draggingMode.value === 'pitch') updatePitchFromEvent(e);
}

function onTopDown(e: PointerEvent) {
  draggingMode.value = 'yaw';
  (e.currentTarget as Element).setPointerCapture(e.pointerId);
  updateYawFromEvent(e);
}

function onTopMove(e: PointerEvent) {
  if (draggingMode.value === 'yaw') updateYawFromEvent(e);
}

function onPointerUp() {
  draggingMode.value = null;
}
</script>

<template>
  <div>
    <div class="diagram-grid">
      <!-- Interactive Side View (Pitch) -->
      <div class="diagram-card" :class="{ active: draggingMode === 'pitch' }">
        <div class="diagram-header">
          <span>{{ lang === 'en' ? 'Side view (pitch)' : 'Вид сбоку (наклон)' }}</span>
          <strong>{{ pitchDeg > 0 ? `+${pitchDeg}°` : `${pitchDeg}°` }}</strong>
        </div>
        <svg
          ref="sideSvgRef"
          viewBox="0 0 150 120"
          class="diagram-svg interactive"
          @pointerdown="onSideDown"
          @pointermove="onSideMove"
          @pointerup="onPointerUp"
          @pointercancel="onPointerUp"
        >
          <defs>
            <marker id="arr-yellow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6 Z" fill="#facc15" />
            </marker>
            <marker id="arr-red" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6 Z" fill="#f43f5e" />
            </marker>
            <marker id="arr-teal" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6 Z" fill="#2dd4bf" />
            </marker>
            <marker id="arr-white" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6 Z" fill="#f8fafc" />
            </marker>
          </defs>

          <!-- Table surface hint -->
          <line x1="8" y1="108" x2="142" y2="108" stroke="#1e3a8a" stroke-width="2" stroke-dasharray="4 3" />
          <text x="10" y="14" fill="#64748b" font-size="8.5">{{ lang === 'en' ? '← to opponent' : '← к сопернику' }}</text>

          <!-- Guide arc -->
          <path d="M 62 24 A 46 46 0 0 0 68 96" fill="none" stroke="rgba(250,204,21,0.16)" stroke-width="1.5" stroke-dasharray="3 3" />

          <!-- Incoming trajectory arrow -->
          <line x1="18" y1="68" x2="72" y2="62" stroke="#34d399" stroke-width="1.6" stroke-dasharray="3 2" />

          <!-- Ball -->
          <circle cx="84" cy="62" r="14" fill="#f97316" fill-opacity="0.22" stroke="#fb923c" stroke-width="2" />

          <!-- Spin arc on ball (side view) -->
          <path
            v-if="spinX > 25"
            d="M 74 46 A 19 19 0 0 1 96 47"
            fill="none"
            stroke="#2dd4bf"
            stroke-width="2"
            marker-end="url(#arr-teal)"
          />
          <path
            v-else-if="spinX < -25"
            d="M 96 47 A 19 19 0 0 0 74 46"
            fill="none"
            stroke="#2dd4bf"
            stroke-width="2"
            marker-end="url(#arr-teal)"
          />

          <!-- Spin deflection vector -->
          <line
            v-if="Math.abs(sideDeflectY) > 4"
            x1="84"
            y1="62"
            x2="84"
            :y2="62 + sideDeflectY"
            stroke="#f43f5e"
            stroke-width="2.2"
            marker-end="url(#arr-red)"
          />

          <!-- Swing direction vector (white) -->
          <line
            v-if="sideSwingArrow"
            :x1="sideSwingArrow.x1"
            :y1="sideSwingArrow.y1"
            :x2="sideSwingArrow.x2"
            :y2="sideSwingArrow.y2"
            stroke="#f8fafc"
            stroke-width="2"
            stroke-dasharray="3 2"
            marker-end="url(#arr-white)"
          />

          <!-- Racket normal -->
          <line
            :x1="sideNormalArrow.x1"
            :y1="sideNormalArrow.y1"
            :x2="sideNormalArrow.x2"
            :y2="sideNormalArrow.y2"
            stroke="#facc15"
            stroke-width="2.2"
          />

          <!-- Draggable handle knob -->
          <circle
            :cx="sideNormalArrow.x2"
            :cy="sideNormalArrow.y2"
            r="13"
            fill="#facc15"
            fill-opacity="0.22"
          />
          <circle
            :cx="sideNormalArrow.x2"
            :cy="sideNormalArrow.y2"
            r="6.5"
            fill="#facc15"
            stroke="#0f172a"
            stroke-width="1.6"
          />

          <!-- Racket face -->
          <line
            :x1="sideRacketLine.x1"
            :y1="sideRacketLine.y1"
            :x2="sideRacketLine.x2"
            :y2="sideRacketLine.y2"
            stroke="#38bdf8"
            stroke-width="5"
            stroke-linecap="round"
          />
        </svg>
      </div>

      <!-- Interactive Top View (Yaw) -->
      <div class="diagram-card" :class="{ active: draggingMode === 'yaw' }">
        <div class="diagram-header">
          <span>{{ lang === 'en' ? 'Top view (yaw)' : 'Вид сверху (поворот)' }}</span>
          <strong>{{ yawDeg > 0 ? `+${yawDeg}°` : `${yawDeg}°` }}</strong>
        </div>
        <svg
          ref="topSvgRef"
          viewBox="0 0 150 120"
          class="diagram-svg interactive"
          @pointerdown="onTopDown"
          @pointermove="onTopMove"
          @pointerup="onPointerUp"
          @pointercancel="onPointerUp"
        >
          <text x="48" y="13" fill="#64748b" font-size="8.5">{{ lang === 'en' ? '↑ to opponent' : '↑ к сопернику' }}</text>

          <!-- Guide arc -->
          <path d="M 42 46 A 44 44 0 0 1 108 46" fill="none" stroke="rgba(250,204,21,0.16)" stroke-width="1.5" stroke-dasharray="3 3" />

          <!-- Incoming line -->
          <line x1="75" y1="20" x2="75" y2="54" stroke="#34d399" stroke-width="1.6" stroke-dasharray="3 2" />

          <!-- Ball -->
          <circle cx="75" cy="64" r="13" fill="#f97316" fill-opacity="0.22" stroke="#fb923c" stroke-width="2" />

          <!-- Sidespin curved arrow -->
          <path
            v-if="spinY > 25"
            d="M 92 56 A 18 18 0 0 0 58 56"
            fill="none"
            stroke="#2dd4bf"
            stroke-width="2"
            marker-end="url(#arr-teal)"
          />
          <path
            v-else-if="spinY < -25"
            d="M 58 56 A 18 18 0 0 1 92 56"
            fill="none"
            stroke="#2dd4bf"
            stroke-width="2"
            marker-end="url(#arr-teal)"
          />

          <!-- Lateral spin kick -->
          <line
            v-if="Math.abs(topDeflectX) > 4"
            x1="75"
            y1="64"
            :x2="75 + topDeflectX"
            y2="64"
            stroke="#f43f5e"
            stroke-width="2.2"
            marker-end="url(#arr-red)"
          />

          <!-- Swing direction vector (white) -->
          <line
            v-if="sideSwingArrow"
            :x1="sideSwingArrow.x1"
            :y1="sideSwingArrow.y1"
            :x2="sideSwingArrow.x2"
            :y2="sideSwingArrow.y2"
            stroke="#f8fafc"
            stroke-width="2"
            stroke-dasharray="3 2"
            marker-end="url(#arr-white)"
          />

          <!-- Racket normal -->
          <line
            :x1="topNormalArrow.x1"
            :y1="topNormalArrow.y1"
            :x2="topNormalArrow.x2"
            :y2="topNormalArrow.y2"
            stroke="#facc15"
            stroke-width="2.2"
          />

          <!-- Draggable handle knob -->
          <circle
            :cx="topNormalArrow.x2"
            :cy="topNormalArrow.y2"
            r="13"
            fill="#facc15"
            fill-opacity="0.22"
          />
          <circle
            :cx="topNormalArrow.x2"
            :cy="topNormalArrow.y2"
            r="6.5"
            fill="#facc15"
            stroke="#0f172a"
            stroke-width="1.6"
          />

          <!-- Racket face -->
          <line
            :x1="topRacketLine.x1"
            :y1="topRacketLine.y1"
            :x2="topRacketLine.x2"
            :y2="topRacketLine.y2"
            stroke="#38bdf8"
            stroke-width="5"
            stroke-linecap="round"
          />
        </svg>
      </div>
    </div>
    <div class="drag-tip">
      {{
        lang === 'en'
          ? 'Drag the yellow dot on the schematic or the cyan racket in 3D'
          : 'Тяните жёлтую точку на схеме или саму голубую ракетку в 3D'
      }}
    </div>
  </div>
</template>

<style scoped>
.diagram-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.diagram-card {
  background: rgba(15, 23, 42, 0.8);
  border: 1px solid rgba(148, 163, 184, 0.18);
  border-radius: 10px;
  padding: 8px 10px;
  transition: border-color 0.15s;
}
.diagram-card:hover,
.diagram-card.active {
  border-color: rgba(250, 204, 21, 0.65);
}
.diagram-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: #94a3b8;
  margin-bottom: 4px;
  white-space: nowrap;
}
.diagram-header span {
  overflow: hidden;
  text-overflow: ellipsis;
}
.diagram-header strong {
  color: #facc15;
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
  min-width: 38px;
  text-align: right;
  flex-shrink: 0;
}
.diagram-svg {
  width: 100%;
  height: auto;
  display: block;
  touch-action: none;
  user-select: none;
}
.diagram-svg.interactive {
  cursor: grab;
}
.diagram-svg.interactive:active {
  cursor: grabbing;
}
.drag-tip {
  margin-top: 6px;
  font-size: 11px;
  color: #fde68a;
  text-align: center;
  opacity: 0.9;
}
</style>
