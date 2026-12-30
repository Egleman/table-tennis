/**
 * Single source of truth for all pre-rendered RU + EN SEO landing pages.
 * Used by scripts/generate-seo.mjs during `npm run build` to emit static HTML
 * with full meta tags, Open Graph, hreflang, JSON-LD (WebApplication + FAQPage),
 * and semantic educational content, while hydrating the 3D simulator with the exact preset.
 */

export const SEO_PAGES = [
  // ===================== RUSSIAN PAGES =====================
  {
    slug: 'ru',
    altSlug: 'en',
    lang: 'ru',
    title: 'СпинТренажёр 3D — Приём подач и физика вращения в настольном теннисе',
    description:
      'Бесплатный 3D-тренажёр настольного тенниса онлайн: 10 видов подач (маятник, нижнее, верхнее, томагавк, лопата), 4 типа накладок (гладкая, короткие и длинные шипы, антиспин), замедление до 1/50x.',
    keywords:
      'тренажер настольный теннис онлайн, прием подач настольный теннис, физика вращения мяча 3d, симулятор настольного тенниса',
    h1: 'СпинТренажёр 3D — интерактивный тренажёр приёма подач в настольном теннисе',
    lead: 'Наглядный 3D-симулятор для игроков и тренеров: выбирайте любую из 10 подач, меняйте угол ракетки и накладку, смотрите траекторию полёта и отскока в замедлении до 1/50x.',
    howToRead:
      'В тренажёре двухцветный мяч и бирюзовые стрелки оси вращения показывают направление спина в реальном времени, а 3D-соперник выполняет характерный замах для каждой подачи.',
    mistakes: [
      'Принимать все подачи вертикальной ракеткой (0°/0°), не компенсируя верхнее, нижнее и боковое вращение.',
      'Смотреть только на мяч в воздухе и не читать движение кисти и угол ракетки соперника в момент контакта.',
      'Использовать одинаковый приём против гладкой накладки, длинных шипов и антиспина.',
    ],
    howToReturn:
      'Используйте ползунки наклона и поворота ракетки (или кнопку «Подобрать угол»), чтобы сразу увидеть, при каком положении лопасти мяч стабильно попадает на сторону соперника.',
    faq: [
      {
        q: 'Насколько точна физика в СпинТренажёре 3D?',
        a: 'Полёт мяча рассчитывается методом Рунге–Кутты 4-го порядка с аэродинамическим сопротивлением и эффектом Магнуса, а контакт с ракеткой и столом — по модели косого удара полой сферы (I = 2/3 mR²) с кулоновским трением и сдвиговой упругостью накладки.',
      },
      {
        q: 'Можно ли пользоваться тренажёром на телефоне в зале?',
        a: 'Да, у тренажёра есть отдельный мобильный интерфейс и поддержка PWA — его можно добавить на главный экран смартфона и открывать даже без интернета.',
      },
    ],
    preset: { lang: 'ru', mode: 'receive', serve: 'pendulum_left', rubber: 'inverted' },
  },
  {
    slug: 'ru/pendulum',
    altSlug: 'en/pendulum-serve',
    lang: 'ru',
    title: 'Как принимать подачу «Маятник» в настольном теннисе — 3D-тренажёр',
    description:
      'Разбор подачи маятник (левое боковое вращение) в 3D: почему мяч улетает в сторону, какой угол поворота ракетки выставить и как компенсировать боковой спин.',
    keywords:
      'подача маятник настольный теннис, как принимать подачу маятник, боковое вращение прием, маятник настольный теннис',
    h1: 'Как принимать подачу «Маятник» (боковое вращение) в настольном теннисе',
    lead: 'Классическая подача «маятник» правши создаёт сильное левое боковое вращение: мяч изгибается в воздухе и при касании прямой ракетки резко улетает в сторону.',
    howToRead:
      'Соперник проводит ракеткой справа налево маятникообразным движением по задней и боковой части мяча. Если кисть проходит под мячом — добавляется нижнее вращение, если вверх — верхнее.',
    mistakes: [
      'Держать ракетку строго прямо (0°) — боковой спин на гладкой накладке сразу уводит мяч за боковую линию.',
      'Путать чисто боковой маятник с нижне-боковым и не открывать лопасть.',
      'Встречать мяч пассивным тычком на прямых ногах вместо мягкого выхода корпусом.',
    ],
    howToReturn:
      'Поверните ракетку на +18°…+28° для компенсации бокового увода и скорректируйте наклон в зависимости от нижней или верхней составляющей. Попробуйте покрутить ползунок «Поворот» в 3D-тренажёре выше.',
    faq: [
      {
        q: 'Куда улетает мяч от подачи «маятник» правши?',
        a: 'При контакте с гладкой накладкой под прямым углом мяч с левым боковым вращением отклоняется в сторону (влево/вправо в зависимости от оси вращения), поэтому ракетку нужно заранее довернуть навстречу сносу.',
      },
      {
        q: 'Почему длинными шипами принимать маятник проще?',
        a: 'У длинных шипов низкое эффективное трение (μ ≈ 0.12): мяч проскальзывает без резкого бокового увода и возвращается сопернику с реверсом его же вращения.',
      },
    ],
    preset: { lang: 'ru', mode: 'receive', serve: 'pendulum_left', rubber: 'inverted' },
  },
  {
    slug: 'ru/reverse-pendulum',
    altSlug: 'en/reverse-pendulum-serve',
    lang: 'ru',
    title: 'Как принимать «Обратный маятник» в настольном теннисе — 3D-симулятор',
    description:
      '3D-разбор подачи обратный маятник (правое боковое вращение): как отличить её от обычного маятника и в какую сторону доворачивать ракетку.',
    keywords:
      'обратный маятник настольный теннис, как принимать обратный маятник, правое боковое вращение прием',
    h1: 'Как принимать подачу «Обратный маятник» в настольном теннисе',
    lead: 'Обратный маятник задаёт противоположное (правое) боковое вращение — при контакте с ракеткой мяч уходит в противоположную сторону по сравнению с обычным маятником.',
    howToRead:
      'Кисть подающего выворачивается изнутри наружу (слева направо), носок ракетки направлен вниз, контакт происходит тыльной дугой движения.',
    mistakes: [
      'По привычке компенсировать подачу в ту же сторону, что и обычный маятник — ошибка удваивается.',
      'Опаздывать с выходом под мяч, когда он «убегает» в сторону от корпуса.',
      'Не учитывать верхнюю составляющую, из-за которой мяч завышается под атаку.',
    ],
    howToReturn:
      'Поверните лопасть ракетки в противоположную сторону (-15°…-28° относительно обычного маятника) и мягко направьте мяч по диагонали или коротко под сетку.',
    faq: [
      {
        q: 'Чем обратный маятник опаснее обычного?',
        a: 'Соперник может делать почти одинаковый замах для обычного и обратного маятника, меняя направление чирка кистью в последнюю долю секунды.',
      },
    ],
    preset: { lang: 'ru', mode: 'receive', serve: 'reverse_pendulum', rubber: 'inverted' },
  },
  {
    slug: 'ru/backspin',
    altSlug: 'en/backspin-serve',
    lang: 'ru',
    title: 'Как принимать нижнее вращение (подрезку) в настольном теннисе — 3D',
    description:
      'Почему мяч падает в сетку на нижнем вращении и какой угол наклона ракетки нужен для надёжной подрезки или топспина. Интерактивный 3D-тренажёр.',
    keywords:
      'как принимать нижнее вращение настольный теннис, прием подрезки, почему мяч падает в сетку, угол ракетки подрезка',
    h1: 'Как принимать нижнее вращение (подрезку) в настольном теннисе',
    lead: 'Сильное нижнее вращение при контакте с гладкой накладкой резко тянет мяч вниз — при вертикальной ракетке он неизбежно сваливается в сетку.',
    howToRead:
      'Ракетка соперника открыта и проходит под мячом вперёд-вниз; после отскока от стола мяч заметно замедляется и «стелется» низко.',
    mistakes: [
      'Подставлять вертикальную ракетку (0°) — мяч мгновенно уходит в сетку.',
      'Пытаться перебить сильный запил плоским ударом без подъёма вверх.',
      'Слишком сильно открывать ракетку на короткий мяч с мощным толчком — мяч улетает за стол.',
    ],
    howToReturn:
      'Откройте ракетку вверх (+25°…+36°) для короткой подрезки вперёд-вниз, либо выйдите ногами под мяч и поднимите его активным топспином вверх.',
    faq: [
      {
        q: 'Какой угол ракетки ставить на сильное нижнее вращение?',
        a: 'Для надёжной подрезки гладкой накладкой обычно требуется открыть лопасть на +25°…+36° и сопроводить мяч вперёд-вниз.',
      },
      {
        q: 'Что будет, если принять нижнее вращение длинными шипами?',
        a: 'Длинные шипы почти не тянут мяч в сетку и возвращают сопернику плоский или слегка верхний мяч (реверс вращения).',
      },
    ],
    preset: { lang: 'ru', mode: 'receive', serve: 'backspin', rubber: 'inverted' },
  },
  {
    slug: 'ru/topspin',
    altSlug: 'en/topspin-serve',
    lang: 'ru',
    title: 'Как принимать верхнее вращение и блокировать топспин — 3D-тренажёр',
    description:
      'Почему мяч улетает за стол на верхнем вращении и как правильно закрыть ракетку для стабильного блока или контрнаката. Проверьте в 3D-симуляторе.',
    keywords:
      'как принимать верхнее вращение, как блокировать топспин настольный теннис, угол ракетки при блоке топспина',
    h1: 'Как принимать верхнее вращение и правильно блокировать топспин',
    lead: 'Верхнее вращение при контакте с накладкой «подбрасывает» мяч вверх и ускоряет его вперёд — открытая или вертикальная ракетка отправляет мяч далеко за стол.',
    howToRead:
      'Соперник чиркает по задней-верхней части мяча движением вперёд-вверх; в воздухе мяч круто ныряет на стол и резко ускоряется после отскока.',
    mistakes: [
      'Принимать верхнее вращение открытой ракеткой (подрезкой) — мяч взлетает свечой или улетает в аут.',
      'Слишком сильно замахиваться назад вместо компактного блока перед собой.',
      'Отходить назад без закрытия угла лопасти.',
    ],
    howToReturn:
      'Закройте ракетку вперёд (-10°…-20°) и встретьте мяч мягким блоком на взлёте или плотным контрнакатом вперёд.',
    faq: [
      {
        q: 'Почему на верхнем вращении нужно закрывать ракетку?',
        a: 'Трение резины о вращающийся вперёд мяч создаёт импульс вверх; наклон лопасти вперёд (в минус) направляет результирующий отскок ниже — прямо на стол соперника.',
      },
    ],
    preset: { lang: 'ru', mode: 'receive', serve: 'topspin', rubber: 'inverted' },
  },
  {
    slug: 'ru/sidespin',
    altSlug: 'en/sidespin-serve',
    lang: 'ru',
    title: 'Как принимать нижне-боковое и комбинированное вращение — 3D',
    description:
      'Комбинированные подачи (нижне-боковое и верхне-боковое вращение): как одновременно компенсировать два вектора спина в 3D-тренажёре.',
    keywords:
      'нижне боковое вращение настольный теннис, как принимать боковое вращение, комбинированные подачи прием',
    h1: 'Как принимать нижне-боковое и комбинированное вращение',
    lead: 'Большинство турнирных подач сочетают боковое вращение с нижним или верхним — поэтому нужно одновременно подбирать и наклон (вверх/вниз), и поворот (влево/вправо).',
    howToRead:
      'Оценивайте две вещи раздельно: направление движения кисти (влево/вправо = сторона бокового спина) и высоту контакта на мяче (под мячом = низ, сбоку-сверху = верх).',
    mistakes: [
      'Компенсировать только нижнее вращение и забыть про боковой доворот (мяч летит мимо стола).',
      'Компенсировать только боковое вращение вертикальной ракеткой (мяч падает в сетку).',
    ],
    howToReturn:
      'На нижне-боковую подачу откройте ракетку (+20°…+30°) и одновременно доверните её навстречу боковому уводу. Проверьте точное сочетание двух углов на 2D-схеме и в 3D.',
    faq: [
      {
        q: 'Как научиться быстро подбирать сразу два угла ракетки?',
        a: 'Включите режим «Тренировка» в тренажёре и попробуйте на глаз выставить наклон и поворот по движению руки соперника и стрелкам вращения.',
      },
    ],
    preset: { lang: 'ru', mode: 'receive', serve: 'side_back', rubber: 'inverted' },
  },
  {
    slug: 'ru/tomahawk',
    altSlug: 'en/tomahawk-serve',
    lang: 'ru',
    title: 'Подача «Томагавк» в настольном теннисе: как читать и принимать — 3D',
    description:
      'Интерактивный 3D-разбор подачи томагавк: траектория руки, сильное боковое/нижнее вращение и правильный угол приёма.',
    keywords:
      'подача томагавк настольный теннис, как принимать подачу томагавк, томагавк вращение',
    h1: 'Как принимать подачу «Томагавк» в настольном теннисе',
    lead: '«Томагавк» выполняется рубящим диагональным движением сверху вниз на уровне головы и создаёт резкое боковое вращение, часто в сочетании с нижним.',
    howToRead:
      'Ракетка стартует высоко у головы и рассекает мяч по диагонали вниз; направление бокового спина зависит от того, какой стороной ракетки (FH или BH) выполнен контакт.',
    mistakes: [
      'Смущаться непривычного высокого замаха и зажимать кисть при приёме.',
      'Недооценивать силу бокового увода после отскока от стола.',
    ],
    howToReturn:
      'Не спешите с ударом — дождитесь высшей точки отскока, скомпенсируйте боковой увод поворотом ракетки и слегка откройте угол.',
    faq: [
      {
        q: 'Можно ли в тренажёре посмотреть технику самой подачи томагавк?',
        a: 'Да, переключите режим на «Сделай спин» и выберите «Томагавк» — вы увидите крупный план движения руки, траекторию замаха и контакт с мячом в замедлении 1/50x.',
      },
    ],
    preset: { lang: 'ru', mode: 'receive', serve: 'tomahawk', rubber: 'inverted' },
  },
  {
    slug: 'ru/shovel',
    altSlug: 'en/shovel-serve',
    lang: 'ru',
    title: 'Подача «Лопата» (Веер / Крюк) в настольном теннисе — 3D-тренажёр',
    description:
      'Как работает подача «лопата» (hook serve) и почему она так неприятна на приёме. Наглядный 3D-симулятор траектории и угла ракетки.',
    keywords:
      'подача лопата настольный теннис, подача веер прием, hook serve настольный теннис',
    h1: 'Как принимать подачу «Лопата» (Веер) в настольном теннисе',
    lead: 'Подача «лопата» (или «крюк») выполняется открытой ладонью с загребающим движением, задавая сильное боковое вращение и маскируя переход между верхним и нижним спином.',
    howToRead:
      'Следите за финальным движением предплечья: если кисть уходит резко вверх — прилетит верхне-боковой мяч; если стелется под мячом — нижне-боковой.',
    mistakes: [
      'Пытаться подрезать верхне-боковую «лопату» — мяч моментально вылетает высоко за стол.',
      'Ошибаться с направлением боковой компенсации.',
    ],
    howToReturn:
      'Определите верх/низ по высоте отскока, прикройте или приоткройте лопасть и доверните ракетку навстречу боковому вращению.',
    faq: [
      {
        q: 'Почему подача «лопата» популярна среди профи?',
        a: 'Она позволяет одной и той же стойкой маскировать и направление, и вертикальный компонент вращения, выбивая принимающего из ритма.',
      },
    ],
    preset: { lang: 'ru', mode: 'receive', serve: 'shovel', rubber: 'inverted' },
  },
  {
    slug: 'ru/long-pips',
    altSlug: 'en/long-pips',
    lang: 'ru',
    title: 'Как работают длинные шипы в настольном теннисе (реверс вращения) — 3D',
    description:
      'Физика длинных шипов в 3D-симуляторе: почему топспин возвращается подрезкой, а подрезка — плоским мячом, и как правильно играть против шипов.',
    keywords:
      'длинные шипы настольный теннис, как работают длинные шипы, реверс вращения шипы, как играть против длинных шипов',
    h1: 'Как работают длинные шипы в настольном теннисе: физика реверса в 3D',
    lead: 'Тонкие и длинные шипы сгибаются при контакте с мячом: из-за низкого эффективного трения мяч проскальзывает и сохраняет направление вращения в пространстве — для соперника это ощущается как полный реверс спина.',
    howToRead:
      'Запомните золотое правило длинных шипов: дали им топспин (верх) → к вам вернётся подрезка (низ); дали подрезку (низ) → вернётся плоский или слегка верхний мяч.',
    mistakes: [
      'Делать второй топспин подряд по возврату от шипов так же, как по обычному блоку — мяч валится в сетку от вернувшегося нижнего вращения.',
      'Пытаться бесконечно «пилить» под длинные шипы — сопернику удобно возвращать вам плоские завышенные мячи.',
    ],
    howToReturn:
      'Переключайте накладки в тренажёре между «Гладкой» и «Длинными шипами» на одной и той же подаче (например, «Верхнее» или «Маятник») и сравните направление бирюзовой стрелки вращения после контакта.',
    faq: [
      {
        q: 'Действительно ли длинные шипы «переворачивают» вращение сами?',
        a: 'Физически вектор вращения мяча в пространстве почти не меняется из-за проскальзывания, но направление полёта мяча меняется на противоположное — поэтому бывший топспин становится для вас нижним вращением.',
      },
      {
        q: 'Какие подачи лучше всего подавать против длинных шипов?',
        a: 'Быстрые длинные плоские подачи без вращения (шипам нечего возвращать) либо сильную длинную подрезку, после которой удобно атаковать вернувшийся плоский мяч.',
      },
    ],
    preset: { lang: 'ru', mode: 'receive', serve: 'topspin', rubber: 'long_pips' },
  },
  {
    slug: 'ru/antispin',
    altSlug: 'en/antispin',
    lang: 'ru',
    title: 'Как работает накладка антиспин в настольном теннисе — 3D-симулятор',
    description:
      'Наглядная физика антиспина в 3D: скользкий топшит + гасящая губка. Как антиспин реагирует на подачи и как правильно играть против антиспина.',
    keywords:
      'антиспин настольный теннис, как работает накладка антиспин, как играть против антиспина',
    h1: 'Как работает накладка «Антиспин» в настольном теннисе',
    lead: 'Антиспин выглядит как гладкая накладка, но имеет скользкую поверхность с низким трением и мягкую гасящую губку — она почти игнорирует чужое вращение и резко замедляет мяч.',
    howToRead:
      'При приёме сложных кручёных подач антиспин позволяет не бояться сильного бокового увода и возвращать сопернику короткий «пустой» мяч или мягкий реверс.',
    mistakes: [
      'Ожидать от антиспина такого же быстрого и закрученного отскока, как от гладкой накладки.',
      'Атаковать «пустой» мяч от антиспина с таким же мощным подъёмом, как по подрезке — мяч улетает за стол.',
    ],
    howToReturn:
      'В тренажёре выше уже выбрана накладка «Антиспин»: попробуйте разные подачи («Маятник», «Верхнее», «Нижнее») и сравните, насколько меньше нужно менять угол ракетки по сравнению с гладкой резиной.',
    faq: [
      {
        q: 'В чём главное отличие антиспина от длинных шипов?',
        a: 'Классический антиспин сильнее гасит скорость мяча за счёт мягкой «мёртвой» губки и чаще возвращает короткий пустой мяч, тогда как длинные шипы дают более выраженный реверс вращения.',
      },
    ],
    preset: { lang: 'ru', mode: 'receive', serve: 'pendulum_left', rubber: 'antispin' },
  },

  // ===================== ENGLISH PAGES =====================
  {
    slug: 'en',
    altSlug: 'ru',
    lang: 'en',
    title: 'TTSpin3D — Table Tennis Spin & Serve Return Simulator',
    description:
      'Free interactive 3D table tennis spin visualizer: 10 real serves (pendulum, reverse pendulum, backspin, topspin, tomahawk, shovel), 4 rubbers (inverted, short pips, long pips, antispin), and 1/50x slow-motion.',
    keywords:
      'table tennis spin simulator, ping pong spin visualizer, how to return table tennis serves, table tennis physics 3d',
    h1: 'TTSpin3D — Interactive Table Tennis Spin & Serve Return Simulator',
    lead: 'Explore table tennis spin physics in real-time 3D: select any of 10 serves, adjust your racket pitch and yaw, switch rubbers, and inspect contact in up to 1/50x slow motion.',
    howToRead:
      'The two-tone spinning ball and cyan spin-axis arrows show live angular velocity while the 3D opponent demonstrates the real service swing for every serve.',
    mistakes: [
      'Holding a flat vertical racket (0°/0°) against heavy topspin, backspin, or sidespin serves.',
      'Watching only the ball flight instead of reading the opponent’s bat angle and wrist brush at contact.',
      'Using the same return angle against inverted rubber, long pips, and antispin.',
    ],
    howToReturn:
      'Drag the racket pitch and yaw sliders (or press Auto Angle) to see immediately how blade orientation neutralizes incoming spin and lands the ball on the table.',
    faq: [
      {
        q: 'How is ball physics calculated in TTSpin3D?',
        a: 'Flight uses 4th-order Runge-Kutta (RK4) integration with aerodynamic drag and Magnus lift; racket and table impacts use the hollow thin-shell oblique impact model (I = 2/3 mR²) with Coulomb friction and tangential restitution.',
      },
      {
        q: 'Does it work on mobile phones?',
        a: 'Yes — TTSpin3D features a dedicated mobile touch interface and PWA support so you can install it to your home screen and use it offline at your club.',
      },
    ],
    preset: { lang: 'en', mode: 'receive', serve: 'pendulum_left', rubber: 'inverted' },
  },
  {
    slug: 'en/pendulum-serve',
    altSlug: 'ru/pendulum',
    lang: 'en',
    title: 'How to Return a Pendulum Serve in Table Tennis — 3D Simulator',
    description:
      'Interactive 3D breakdown of the forehand pendulum serve (left sidespin): why the ball kicks sideways off your racket and how to angle your blade to return it cleanly.',
    keywords:
      'how to return pendulum serve, table tennis sidespin simulator, return sidespin serve ping pong',
    h1: 'How to Return a Pendulum Serve (Sidespin) in Table Tennis',
    lead: 'The classic right-handed forehand pendulum serve imparts heavy sidespin that curves through the air and kicks sharply sideways upon hitting a flat inverted rubber.',
    howToRead:
      'Watch the opponent’s bat swing right-to-left like a clock pendulum across the back/side of the ball. Brushing underneath adds backspin; finishing upward adds topspin.',
    mistakes: [
      'Aiming straight down the middle with a 0° yaw angle — sidespin kicks the ball wide off the table.',
      'Ignoring the hidden backspin or topspin component mixed into the pendulum motion.',
      'Jabbing passively instead of stepping into the ball with a relaxed wrist.',
    ],
    howToReturn:
      'Angle your racket yaw (+18° to +28°) to counteract the lateral spin kick, and adjust pitch up for underspin or down for topspin. Test the exact angle in the 3D simulator above.',
    faq: [
      {
        q: 'Why does a sidespin serve fly off the side of the table?',
        a: 'High-friction inverted rubber grips the spinning ball surface and converts its tangential rotation into a sideways frictional impulse, deflecting the rebound.',
      },
    ],
    preset: { lang: 'en', mode: 'receive', serve: 'pendulum_left', rubber: 'inverted' },
  },
  {
    slug: 'en/reverse-pendulum-serve',
    altSlug: 'ru/reverse-pendulum',
    lang: 'en',
    title: 'How to Return a Reverse Pendulum Serve — 3D Spin Visualizer',
    description:
      'See how reverse pendulum right sidespin kicks in the opposite direction and practice compensating your racket angle in interactive 3D.',
    keywords:
      'reverse pendulum serve return, table tennis reverse pendulum, right sidespin return',
    h1: 'How to Return a Reverse Pendulum Serve in Table Tennis',
    lead: 'The reverse pendulum generates opposite sidespin to a regular pendulum — kicking the ball the other way off your rubber and catching receivers off guard.',
    howToRead:
      'The server snaps the wrist inside-out (left-to-right) with the racket tip pointing downward.',
    mistakes: [
      'Compensating in the same direction as a regular pendulum serve — doubling the error.',
      'Standing upright and getting jammed as the ball curves away from your strike zone.',
    ],
    howToReturn:
      'Turn your blade yaw in the opposite direction to counter the leftward kick and keep a compact stroke.',
    faq: [
      {
        q: 'How do I tell regular and reverse pendulum serves apart?',
        a: 'Watch the direction of the racket tip at the exact moment of contact: right-to-left is regular pendulum; inside-out left-to-right is reverse pendulum.',
      },
    ],
    preset: { lang: 'en', mode: 'receive', serve: 'reverse_pendulum', rubber: 'inverted' },
  },
  {
    slug: 'en/backspin-serve',
    altSlug: 'ru/backspin',
    lang: 'en',
    title: 'How to Return a Backspin Serve in Table Tennis — 3D Simulator',
    description:
      'Learn why heavy underspin pulls the ball into the net and test the exact open racket pitch needed for a crisp push or topspin loop in 3D.',
    keywords:
      'how to return backspin serve, table tennis underspin simulator, why ball goes into net backspin',
    h1: 'How to Return a Backspin (Underspin) Serve in Table Tennis',
    lead: 'Heavy underspin pulls the ball downward upon hitting grippy rubber — a vertical racket sends it straight into the net.',
    howToRead:
      'The server slices underneath the ball with an open blade; after bouncing, the ball slows down and stays low.',
    mistakes: [
      'Blocking with a vertical 0° blade — the ball drops immediately into the net.',
      'Trying to flat-hit heavy backspin without lifting upward.',
    ],
    howToReturn:
      'Open your blade face (+25° to +36°) to push cleanly forward-down, or drop your shoulder and brush upward with a topspin loop.',
    faq: [
      {
        q: 'What racket angle should I use against heavy backspin?',
        a: 'For a reliable push with inverted rubber, open your blade face to roughly +25°…+36° and move smoothly forward-down through the contact.',
      },
    ],
    preset: { lang: 'en', mode: 'receive', serve: 'backspin', rubber: 'inverted' },
  },
  {
    slug: 'en/topspin-serve',
    altSlug: 'ru/topspin',
    lang: 'en',
    title: 'How to Block Topspin & Return Topspin Serves — 3D Simulator',
    description:
      'Understand why topspin pops up off an open paddle and practice closing your blade angle in interactive 3D slow motion.',
    keywords:
      'how to block topspin table tennis, return topspin serve, table tennis racket angle topspin',
    h1: 'How to Return Topspin Serves and Block Topspin in Table Tennis',
    lead: 'Topspin kicks upward and forward off your rubber — an open or flat racket sends the ball sailing long off the end of the table.',
    howToRead:
      'The opponent brushes upward over the back of the ball; it dips sharply onto the table and accelerates after the bounce.',
    mistakes: [
      'Trying to push a topspin serve with an open blade — the ball pops up high or goes long.',
      'Swinging too big instead of taking a compact block early off the bounce.',
    ],
    howToReturn:
      'Close your racket face (-10° to -20°) and meet the ball compactly in front of your body with a firm block or counter-drive.',
    faq: [
      {
        q: 'Why does closing the racket keep topspin on the table?',
        a: 'Friction against the forward-spinning ball pushes it upward; tilting the blade face downward redirects the rebound low over the net.',
      },
    ],
    preset: { lang: 'en', mode: 'receive', serve: 'topspin', rubber: 'inverted' },
  },
  {
    slug: 'en/sidespin-serve',
    altSlug: 'ru/sidespin',
    lang: 'en',
    title: 'How to Return Sidespin & Side-Backspin Serves — 3D Visualizer',
    description:
      'Master combined side-backspin and side-topspin serves by visualizing both vertical and lateral spin deflection simultaneously in 3D.',
    keywords:
      'how to return sidespin serve, side backspin table tennis, read combined spin table tennis',
    h1: 'How to Return Combined Side-Backspin Serves in Table Tennis',
    lead: 'Most match serves combine sidespin with either backspin or topspin, requiring you to adjust both blade pitch and blade yaw at the same time.',
    howToRead:
      'Split your read into two cues: sideways bat path tells you left vs. right sidespin, while contact height on the ball tells you backspin vs. topspin.',
    mistakes: [
      'Opening the blade for backspin while forgetting to turn the yaw for sidespin.',
      'Compensating for sidespin with a vertical blade so the backspin pulls the ball into the net.',
    ],
    howToReturn:
      'Open the racket (+20° to +30°) AND turn it into the lateral drift simultaneously. Use the 2D contact diagram to see both deflection arrows live.',
    faq: [
      {
        q: 'How can I train reading combined spins faster?',
        a: 'Switch to Quiz Mode in TTSpin3D — the serve name is hidden so you must read the 3D swing and ball spin arrows to land your return.',
      },
    ],
    preset: { lang: 'en', mode: 'receive', serve: 'side_back', rubber: 'inverted' },
  },
  {
    slug: 'en/tomahawk-serve',
    altSlug: 'ru/tomahawk',
    lang: 'en',
    title: 'How to Return the Tomahawk Serve in Table Tennis — 3D Simulator',
    description:
      'Visualize the high diagonal tomahawk service motion, its sharp sidespin kick, and the optimal return racket angle in 3D.',
    keywords:
      'tomahawk serve table tennis, how to return tomahawk serve, tomahawk spin',
    h1: 'How to Return the Tomahawk Serve in Table Tennis',
    lead: 'The tomahawk serve uses an overhead axe-like slash to impart sharp sidespin and underspin that jumps sideways off the bounce.',
    howToRead:
      'The server starts with the racket near head height and cuts diagonally downward across the side of the ball.',
    mistakes: [
      'Rushing the return because the overhead motion looks unfamiliar.',
      'Underestimating the lateral kick on the rubber.',
    ],
    howToReturn:
      'Wait for the peak of the bounce, adjust yaw against the sidespin kick, and open the face slightly for underspin.',
    faq: [
      {
        q: 'Can I see how to perform the tomahawk serve myself?',
        a: 'Yes — switch to Make the Spin mode and choose Tomahawk to inspect the arm arc and brush contact in 1/50x slow motion.',
      },
    ],
    preset: { lang: 'en', mode: 'receive', serve: 'tomahawk', rubber: 'inverted' },
  },
  {
    slug: 'en/shovel-serve',
    altSlug: 'ru/shovel',
    lang: 'en',
    title: 'How to Return the Shovel (Hook) Serve — 3D Table Tennis Simulator',
    description:
      'Break down the hook / shovel serve spin mechanics in 3D and learn how to read its deceptive side-topspin and side-backspin variations.',
    keywords:
      'shovel serve table tennis, hook serve return table tennis, how to return hook serve',
    h1: 'How to Return the Shovel (Hook) Serve in Table Tennis',
    lead: 'The shovel (hook) serve scoops across the ball with an open palm, generating heavy sidespin while disguising topspin vs. backspin.',
    howToRead:
      'Watch the follow-through height: an upward finish signals side-topspin, while a low flat sweep signals side-backspin.',
    mistakes: [
      'Pushing a side-topspin shovel serve with an open blade, popping it up long.',
      'Misreading the sideways direction and aiming the wrong way.',
    ],
    howToReturn:
      'Read the bounce height, adjust pitch accordingly, and turn your blade yaw to counter the hook spin.',
    faq: [
      {
        q: 'Why is the hook serve so effective in matches?',
        a: 'It disguises vertical spin variations behind a nearly identical scooping motion.',
      },
    ],
    preset: { lang: 'en', mode: 'receive', serve: 'shovel', rubber: 'inverted' },
  },
  {
    slug: 'en/long-pips',
    altSlug: 'ru/long-pips',
    lang: 'en',
    title: 'How Long Pips Work in Table Tennis (Spin Reversal) — 3D Physics',
    description:
      'Interactive 3D long pips simulator: see why topspin returns as backspin and backspin returns as dead/topspin, and learn how to play against long pimples.',
    keywords:
      'how long pips work table tennis, long pips spin reversal, how to play against long pips',
    h1: 'How Long Pips Work in Table Tennis: 3D Spin Reversal Explained',
    lead: 'Tall, flexible long pimples bend on contact, lowering effective friction so the ball slips and preserves its rotation in space — reversing the spin relative to its new flight direction.',
    howToRead:
      'Remember the golden rule: hit topspin into long pips → backspin comes back; push backspin into long pips → a dead or light-topspin ball comes back.',
    mistakes: [
      'Trying to loop twice in a row with the same stroke without lifting the returned backspin.',
      'Pushing endlessly into long pips, giving them easy control and floaty returns.',
    ],
    howToReturn:
      'Toggle between Inverted and Long Pips in the 3D simulator above on a Topspin or Pendulum serve and watch how the cyan spin arrow stays preserved in space after rebound.',
    faq: [
      {
        q: 'Do long pips actually reverse the ball’s physical rotation?',
        a: 'No — the ball keeps spinning in the same direction in 3D space because it slips across the bending pimples, but since its flight direction reverses, that same rotation now acts as the opposite spin.',
      },
      {
        q: 'What are the best serves against long pips?',
        a: 'Fast, deep no-spin serves (giving the pips no spin to reverse) or heavy long backspin serves followed by a third-ball drive against the floaty return.',
      },
    ],
    preset: { lang: 'en', mode: 'receive', serve: 'topspin', rubber: 'long_pips' },
  },
  {
    slug: 'en/antispin',
    altSlug: 'ru/antispin',
    lang: 'en',
    title: 'How Antispin Rubber Works in Table Tennis — 3D Physics Simulator',
    description:
      'Visualize how antispin rubber’s slick topsheet and damping sponge neutralize incoming spin and deaden speed in interactive 3D.',
    keywords:
      'how antispin rubber works table tennis, antispin ping pong simulator, play against antispin',
    h1: 'How Antispin Rubber Works in Table Tennis',
    lead: 'Antispin looks like smooth inverted rubber, but its low-friction topsheet and soft damping sponge absorb pace and neutralize heavy incoming spin.',
    howToRead:
      'Because antispin ignores most incoming spin, returns come back slower, shorter, and dead (or with mild spin reversal on heavy loops).',
    mistakes: [
      'Assuming a ball returned by antispin carries heavy spin like inverted rubber.',
      'Over-lifting a dead antispin return so it flies long off the table.',
    ],
    howToReturn:
      'Antispin is pre-selected in the simulator above: switch between Pendulum, Topspin, and Backspin serves to compare how little angle adjustment it requires compared to inverted rubber.',
    faq: [
      {
        q: 'What is the difference between antispin and long pips?',
        a: 'Classic antispin uses a soft damping sponge to absorb pace and return short dead balls, while long pips bend to preserve more spin reversal with a livelier rebound.',
      },
    ],
    preset: { lang: 'en', mode: 'receive', serve: 'pendulum_left', rubber: 'antispin' },
  },
];
