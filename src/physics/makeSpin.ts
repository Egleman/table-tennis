import type { MakeSpinPreset } from './types';

/**
 * 10 authentic serve-creation presets for "Сделай спин" mode.
 * Player stands on the near side (z ≈ +1.34) and serves toward the far side (-Z).
 * Every preset bounces on your side first, clears the net, and lands on the far side
 * purely via exact hollow-sphere oblique impact physics + RK4 aerodynamics!
 */
export const MAKE_SPIN_PRESETS: MakeSpinPreset[] = [
  {
    id: 'backspin',
    name: 'Нижнее (Подрезка)',
    description: 'Открытая ракетка скользит вперёд-вниз под нижней частью мяча — создаётся мощное нижнее вращение.',
    brushHint: 'Раскройте ракетку и проведите накладкой под мячом вперёд и вниз.',
    startPos: { x: 0.18, y: 0.34, z: 1.48 },
    cameraOffset: { x: 0.68, y: 0.22, z: -0.36 },
    config: { pitchDeg: 29, yawDeg: -4, swingElevationDeg: -43, swingAzimuthDeg: -4, swingSpeed: 6.2 },
  },
  {
    id: 'topspin',
    name: 'Верхнее (Накат)',
    description: 'Закрытая ракетка ускоряется вперёд-вверх по верхней грани мяча — мяч резко ныряет на дальнюю половину.',
    brushHint: 'Закройте ракетку и ускорьте её вверх в момент касания.',
    startPos: { x: 0.16, y: 0.34, z: 1.48 },
    cameraOffset: { x: 0.68, y: 0.20, z: -0.38 },
    config: { pitchDeg: -37, yawDeg: -3, swingElevationDeg: 23, swingAzimuthDeg: -3, swingSpeed: 5.6 },
  },
  {
    id: 'nospin',
    name: 'Плоская (Без вращения)',
    description: 'Ракетка бьёт почти перпендикулярно своей плоскости без скольжения резины — мяч летит почти без вращения.',
    brushHint: 'Направьте удар через центр мяча, сводя скольжение к минимуму.',
    startPos: { x: 0.12, y: 0.34, z: 1.48 },
    cameraOffset: { x: 0.66, y: 0.24, z: -0.36 },
    config: { pitchDeg: -11, yawDeg: -2, swingElevationDeg: -48, swingAzimuthDeg: -2, swingSpeed: 3.2 },
  },
  {
    id: 'pendulum_left',
    name: 'Маятник (Боковое левое)',
    description: 'Классический маятник: ракетка проносится по дуге справа налево по задней части мяча, закручивая его вбок.',
    brushHint: 'Ускорьте кисть влево поперёк траектории мяча.',
    startPos: { x: 0.32, y: 0.34, z: 1.48 },
    cameraOffset: { x: 0.52, y: 0.28, z: -0.56 },
    config: { pitchDeg: 7, yawDeg: -8, swingElevationDeg: -31, swingAzimuthDeg: -52, swingSpeed: 4 },
  },
  {
    id: 'reverse_pendulum',
    name: 'Обратный маятник (Бок. правое)',
    description: 'Кисть выворачивается наружу, ракетка чиркает слева направо — мяч закручивается в противоположную сторону.',
    brushHint: 'Проведите кисть наружу, вправо.',
    startPos: { x: -0.28, y: 0.34, z: 1.48 },
    cameraOffset: { x: -0.52, y: 0.28, z: -0.56 },
    config: { pitchDeg: 7, yawDeg: 8, swingElevationDeg: -31, swingAzimuthDeg: 52, swingSpeed: 4 },
  },
  {
    id: 'side_back',
    name: 'Нижне-боковое (Маятник)',
    description: 'Комбинация маятника и подрезки: открытая ракетка проходит под мячом и одновременно уходит влево.',
    brushHint: 'Раскройте ракетку и проведите ею вниз и влево.',
    startPos: { x: 0.30, y: 0.34, z: 1.48 },
    cameraOffset: { x: 0.56, y: 0.26, z: -0.54 },
    config: { pitchDeg: 14, yawDeg: -8, swingElevationDeg: -52, swingAzimuthDeg: -46, swingSpeed: 6 },
  },
  {
    id: 'side_top',
    name: 'Верхне-боковое (Быстрый маятник)',
    description: 'Ракетка в момент касания уходит влево и вверх — мяч получает одновременно верхнее и боковое вращение.',
    brushHint: 'Прикройте ракетку и ускорьте её вверх и влево.',
    startPos: { x: 0.30, y: 0.34, z: 1.48 },
    cameraOffset: { x: 0.56, y: 0.22, z: -0.54 },
    config: { pitchDeg: -10, yawDeg: -8, swingElevationDeg: 39, swingAzimuthDeg: -46, swingSpeed: 4.2 },
  },
  {
    id: 'tomahawk',
    name: 'Томагавк (Нижн. + прав. бок.)',
    description: 'Рубящее движение сверху-сбоку вправо-вниз, как топором — даёт сильное нижне-боковое вращение.',
    brushHint: 'Начните высоко и проведите ракетку вниз и вправо.',
    startPos: { x: -0.26, y: 0.35, z: 1.48 },
    cameraOffset: { x: -0.56, y: 0.26, z: -0.52 },
    config: { pitchDeg: 22, yawDeg: 8, swingElevationDeg: -47, swingAzimuthDeg: 46, swingSpeed: 6 },
  },
  {
    id: 'shovel',
    name: '«Лопата» / Веер (Верх. + прав. бок.)',
    description: 'Черпающий мах снизу-вверх и вправо — мяч летит с верхне-боковым вращением.',
    brushHint: 'Проведите закрытую ракетку вверх и вправо.',
    startPos: { x: -0.26, y: 0.34, z: 1.48 },
    cameraOffset: { x: -0.56, y: 0.22, z: -0.52 },
    config: { pitchDeg: -10, yawDeg: 8, swingElevationDeg: 39, swingAzimuthDeg: 46, swingSpeed: 4.2 },
  },
  {
    id: 'corkscrew',
    name: 'Винтовая (Corkscrew)',
    description: 'Сильный поперечный срез с открытой/боковой гранью — мяч резко смещается в сторону после отскока.',
    brushHint: 'Подхватите мяч снизу, направляя открытую ракетку влево.',
    startPos: { x: 0.24, y: 0.34, z: 1.48 },
    cameraOffset: { x: 0.54, y: 0.28, z: -0.54 },
    config: { pitchDeg: 43, yawDeg: 29, swingElevationDeg: -1, swingAzimuthDeg: -56, swingSpeed: 6.2 },
  },
];
