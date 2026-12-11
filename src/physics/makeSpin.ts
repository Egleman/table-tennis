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
    description: 'Открытая ракетка скользит вперёд-вниз под нижней частью мяча — создаётся мощное нижнее вращение (~43 об/с).',
    brushHint: 'Ракетка открыта вверх (+23°), быстрый срез вперёд-вниз (-55°) по нижней части мяча.',
    startPos: { x: 0.18, y: 0.34, z: 1.48 },
    cameraOffset: { x: 0.68, y: 0.22, z: -0.36 },
    config: { pitchDeg: 23, yawDeg: -4, swingElevationDeg: -55, swingAzimuthDeg: -4, swingSpeed: 7.4 },
  },
  {
    id: 'topspin',
    name: 'Верхнее (Накат)',
    description: 'Закрытая ракетка ускоряется вперёд-вверх по верхней грани мяча — мяч резко ныряет на дальнюю половину.',
    brushHint: 'Ракетка закрыта (-44°), резкий мах вперёд-вверх (+24°).',
    startPos: { x: 0.16, y: 0.34, z: 1.48 },
    cameraOffset: { x: 0.68, y: 0.20, z: -0.38 },
    config: { pitchDeg: -44, yawDeg: -3, swingElevationDeg: 24, swingAzimuthDeg: -3, swingSpeed: 5.4 },
  },
  {
    id: 'nospin',
    name: 'Плоская (Без вращения)',
    description: 'Ракетка бьёт почти перпендикулярно своей плоскости без скольжения резины — мяч летит почти без вращения (~3 об/с).',
    brushHint: 'Угол ракетки (-28°) совпадает с направлением удара (-32°): прямой толчок без чирканья.',
    startPos: { x: 0.12, y: 0.34, z: 1.48 },
    cameraOffset: { x: 0.66, y: 0.24, z: -0.36 },
    config: { pitchDeg: -28, yawDeg: -2, swingElevationDeg: -32, swingAzimuthDeg: -2, swingSpeed: 4.0 },
  },
  {
    id: 'pendulum_left',
    name: 'Маятник (Боковое левое)',
    description: 'Классический маятник: ракетка проносится по дуге справа налево по задней части мяча, закручивая его вбок.',
    brushHint: 'Мах уходит резко влево (-52°) поперёк траектории полёта.',
    startPos: { x: 0.32, y: 0.34, z: 1.48 },
    cameraOffset: { x: 0.52, y: 0.28, z: -0.56 },
    config: { pitchDeg: 1, yawDeg: -8, swingElevationDeg: -34, swingAzimuthDeg: -52, swingSpeed: 4.6 },
  },
  {
    id: 'reverse_pendulum',
    name: 'Обратный маятник (Бок. правое)',
    description: 'Кисть выворачивается наружу, ракетка чиркает слева направо — мяч закручивается в противоположную сторону.',
    brushHint: 'Мах идёт по дуге слева направо (+52°) с выхлестом кисти наружу.',
    startPos: { x: -0.28, y: 0.34, z: 1.48 },
    cameraOffset: { x: -0.52, y: 0.28, z: -0.56 },
    config: { pitchDeg: 1, yawDeg: 8, swingElevationDeg: -34, swingAzimuthDeg: 52, swingSpeed: 4.6 },
  },
  {
    id: 'side_back',
    name: 'Нижне-боковое (Маятник)',
    description: 'Комбинация маятника и подрезки: открытая ракетка проходит под мячом и одновременно уходит влево.',
    brushHint: 'Открытый угол (+11°) + быстрый мах вниз (-54°) и влево (-46°).',
    startPos: { x: 0.30, y: 0.34, z: 1.48 },
    cameraOffset: { x: 0.56, y: 0.26, z: -0.54 },
    config: { pitchDeg: 11, yawDeg: -8, swingElevationDeg: -54, swingAzimuthDeg: -46, swingSpeed: 7.0 },
  },
  {
    id: 'side_top',
    name: 'Верхне-боковое (Быстрый маятник)',
    description: 'Ракетка в момент касания уходит влево и вверх — мяч получает одновременно верхнее и боковое вращение.',
    brushHint: 'Закрытый угол (-13°) + быстрый мах вверх (+40°) и влево (-46°).',
    startPos: { x: 0.30, y: 0.34, z: 1.48 },
    cameraOffset: { x: 0.56, y: 0.22, z: -0.54 },
    config: { pitchDeg: -13, yawDeg: -8, swingElevationDeg: 40, swingAzimuthDeg: -46, swingSpeed: 4.2 },
  },
  {
    id: 'tomahawk',
    name: 'Томагавк (Нижн. + прав. бок.)',
    description: 'Рубящее движение сверху-сбоку вправо-вниз, как топором — даёт сильное нижне-боковое вращение.',
    brushHint: 'Высокий замах, рубящий мах вниз (-50°) и вправо (+46°) по боку мяча.',
    startPos: { x: -0.26, y: 0.35, z: 1.48 },
    cameraOffset: { x: -0.56, y: 0.26, z: -0.52 },
    config: { pitchDeg: 18, yawDeg: 8, swingElevationDeg: -50, swingAzimuthDeg: 46, swingSpeed: 7.4 },
  },
  {
    id: 'shovel',
    name: '«Лопата» / Веер (Верх. + прав. бок.)',
    description: 'Черпающий мах снизу-вверх и вправо — мяч летит с верхне-боковым вращением.',
    brushHint: 'Закрытый угол (-13°) + ускорение вверх (+40°) и вправо (+46°).',
    startPos: { x: -0.26, y: 0.34, z: 1.48 },
    cameraOffset: { x: -0.56, y: 0.22, z: -0.52 },
    config: { pitchDeg: -13, yawDeg: 8, swingElevationDeg: 40, swingAzimuthDeg: 46, swingSpeed: 4.2 },
  },
  {
    id: 'corkscrew',
    name: 'Винтовая (Corkscrew)',
    description: 'Сильный поперечный срез с открытой/боковой гранью — мяч резко смещается в сторону после отскока.',
    brushHint: 'Резкий боковой срез вниз (-48°) и влево (-56°).',
    startPos: { x: 0.24, y: 0.34, z: 1.48 },
    cameraOffset: { x: 0.54, y: 0.28, z: -0.54 },
    config: { pitchDeg: 8, yawDeg: -10, swingElevationDeg: -48, swingAzimuthDeg: -56, swingSpeed: 5.4 },
  },
];
