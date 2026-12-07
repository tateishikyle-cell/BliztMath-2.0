import {
  AdminCustomQuestionPayload,
  AdminHardQuestionPreset,
  DifficultyConfig,
  DifficultyPreset,
  MathOperation,
  MathQuestion,
  RoomSettings,
} from '../types/game';

export interface DifficultyLevelMeta {
  level: number;
  label: string;
  description: string;
  operations: MathOperation[];
  minNumber: number;
  maxNumber: number;
  allowNegatives: boolean;
}

export interface OperationMeta {
  id: MathOperation;
  label: string;
  shortLabel: string;
  symbol: string;
  example: string;
}

export const OPERATION_CATALOG: OperationMeta[] = [
  { id: 'add', label: 'Addition', shortLabel: 'Add', symbol: '+', example: '24 + 18' },
  { id: 'subtract', label: 'Subtraction', shortLabel: 'Subtract', symbol: '−', example: '63 − 27' },
  { id: 'multiply', label: 'Multiplication', shortLabel: 'Multiply', symbol: '×', example: '14 × 8' },
  { id: 'divide', label: 'Division', shortLabel: 'Divide', symbol: '÷', example: '144 ÷ 12' },
  { id: 'square', label: 'Powers (x² / x³)', shortLabel: 'Powers', symbol: 'x²', example: '15²' },
  { id: 'mixed', label: 'Order of Operations', shortLabel: 'Multi-Step', symbol: '( )', example: '(6 + 5) × 4' },
  { id: 'percent', label: 'Percentages', shortLabel: 'Percent', symbol: '%', example: '25% of 80' },
  { id: 'algebra', label: 'Missing Value (x)', shortLabel: 'Algebra', symbol: 'x', example: '3x + 4 = 25' },
  { id: 'word', label: 'Word Problems (All Kinds)', shortLabel: 'Word', symbol: 'W', example: 'Speed, $, % & geometry' },
];

export const DIFFICULTY_LEVEL_TABLE: DifficultyLevelMeta[] = [
  {
    level: 1,
    label: 'Warmup',
    description: 'Simple single & low double-digit addition and subtraction',
    operations: ['add', 'subtract'],
    minNumber: 1,
    maxNumber: 15,
    allowNegatives: false,
  },
  {
    level: 2,
    label: 'Easy',
    description: 'Addition, subtraction & times tables up to 25',
    operations: ['add', 'subtract', 'multiply'],
    minNumber: 2,
    maxNumber: 25,
    allowNegatives: false,
  },
  {
    level: 3,
    label: 'Casual',
    description: 'All four basic operations with clean division',
    operations: ['add', 'subtract', 'multiply', 'divide'],
    minNumber: 2,
    maxNumber: 35,
    allowNegatives: false,
  },
  {
    level: 4,
    label: 'Medium',
    description: 'Double-digit arithmetic, percentages & clean division',
    operations: ['add', 'subtract', 'multiply', 'divide', 'percent'],
    minNumber: 4,
    maxNumber: 60,
    allowNegatives: false,
  },
  {
    level: 5,
    label: 'Challenging',
    description: 'Introduces powers, missing-value algebra & negative numbers',
    operations: ['add', 'subtract', 'multiply', 'divide', 'square', 'algebra'],
    minNumber: 6,
    maxNumber: 95,
    allowNegatives: true,
  },
  {
    level: 6,
    label: 'Hard',
    description: '2-digit multiplication, multi-step expressions & negatives',
    operations: ['add', 'subtract', 'multiply', 'divide', 'square', 'mixed'],
    minNumber: 11,
    maxNumber: 150,
    allowNegatives: true,
  },
  {
    level: 7,
    label: 'Very Hard',
    description: '3-digit sums, heavy products, powers & order of operations',
    operations: ['add', 'subtract', 'multiply', 'divide', 'square', 'mixed', 'percent', 'algebra'],
    minNumber: 15,
    maxNumber: 280,
    allowNegatives: true,
  },
  {
    level: 8,
    label: 'Brutal',
    description: '2-digit × 2-digit blitz, cubes & nested multi-step equations',
    operations: ['add', 'subtract', 'multiply', 'divide', 'square', 'mixed', 'percent', 'algebra'],
    minNumber: 22,
    maxNumber: 450,
    allowNegatives: true,
  },
  {
    level: 9,
    label: 'Master',
    description: 'High-speed 3-digit mental math, cubes & 3-step expressions',
    operations: ['add', 'subtract', 'multiply', 'divide', 'square', 'mixed', 'percent', 'algebra'],
    minNumber: 35,
    maxNumber: 700,
    allowNegatives: true,
  },
  {
    level: 10,
    label: 'Extreme',
    description: 'Olympiad-grade arithmetic, huge products, cubes & compound chains',
    operations: ['add', 'subtract', 'multiply', 'divide', 'square', 'mixed', 'percent', 'algebra'],
    minNumber: 50,
    maxNumber: 999,
    allowNegatives: true,
  },
  {
    level: 11,
    label: 'Grandmaster',
    description: '4-digit sums, heavy 2-digit × 2-digit blitz & multi-term chains',
    operations: ['add', 'subtract', 'multiply', 'divide', 'square', 'mixed', 'percent', 'algebra'],
    minNumber: 75,
    maxNumber: 1500,
    allowNegatives: true,
  },
  {
    level: 12,
    label: 'Relentless',
    description: 'Large 4-digit arithmetic, 3-digit × 2-digit products & high squares',
    operations: ['add', 'subtract', 'multiply', 'divide', 'square', 'mixed', 'percent', 'algebra'],
    minNumber: 100,
    maxNumber: 2200,
    allowNegatives: true,
  },
  {
    level: 13,
    label: 'Insane',
    description: 'Fast 3-digit products, large cubes & multi-step algebra',
    operations: ['add', 'subtract', 'multiply', 'divide', 'square', 'mixed', 'percent', 'algebra'],
    minNumber: 140,
    maxNumber: 3000,
    allowNegatives: true,
  },
  {
    level: 14,
    label: 'Savage',
    description: 'Massive dividends, 4-term chains & advanced order of operations',
    operations: ['add', 'subtract', 'multiply', 'divide', 'square', 'mixed', 'percent', 'algebra'],
    minNumber: 180,
    maxNumber: 4000,
    allowNegatives: true,
  },
  {
    level: 15,
    label: 'Nightmare',
    description: 'Tournament blitz with 4-digit sums, cubes & 4th powers',
    operations: ['add', 'subtract', 'multiply', 'divide', 'square', 'mixed', 'percent', 'algebra'],
    minNumber: 240,
    maxNumber: 5200,
    allowNegatives: true,
  },
  {
    level: 16,
    label: 'Apex',
    description: '3-digit × 2-digit & 3-digit squaring under clock pressure',
    operations: ['add', 'subtract', 'multiply', 'divide', 'square', 'mixed', 'percent', 'algebra'],
    minNumber: 320,
    maxNumber: 6800,
    allowNegatives: true,
  },
  {
    level: 17,
    label: 'Titan',
    description: 'High-volume mental calculation, nested brackets & tough algebra',
    operations: ['add', 'subtract', 'multiply', 'divide', 'square', 'mixed', 'percent', 'algebra'],
    minNumber: 420,
    maxNumber: 8500,
    allowNegatives: true,
  },
  {
    level: 18,
    label: 'Supernova',
    description: '5-digit arithmetic, 3-digit × 3-digit products & deep chains',
    operations: ['add', 'subtract', 'multiply', 'divide', 'square', 'mixed', 'percent', 'algebra'],
    minNumber: 550,
    maxNumber: 11000,
    allowNegatives: true,
  },
  {
    level: 19,
    label: 'Mythic',
    description: 'Human-calculator speed rounds with huge powers & compounds',
    operations: ['add', 'subtract', 'multiply', 'divide', 'square', 'mixed', 'percent', 'algebra'],
    minNumber: 750,
    maxNumber: 15000,
    allowNegatives: true,
  },
  {
    level: 20,
    label: 'Transcendent',
    description: 'Maximum Lv. 20 overdrive: massive products, 4th powers, chains & algebra',
    operations: ['add', 'subtract', 'multiply', 'divide', 'square', 'mixed', 'percent', 'algebra'],
    minNumber: 1000,
    maxNumber: 25000,
    allowNegatives: true,
  },
];

export const MAX_DIFFICULTY_LEVEL = DIFFICULTY_LEVEL_TABLE.length;

export const PRESET_TO_LEVEL: Record<Exclude<DifficultyPreset, 'custom'>, number> = {
  easy: 2,
  medium: 4,
  hard: 7,
  extreme: 10,
  insane: 20,
};

export function getDifficultyMeta(level: number): DifficultyLevelMeta {
  const clamped = Math.max(1, Math.min(MAX_DIFFICULTY_LEVEL, Math.round(level)));
  return DIFFICULTY_LEVEL_TABLE[clamped - 1];
}

export function buildDifficultyFromLevel(level: number): DifficultyConfig {
  const meta = getDifficultyMeta(level);
  const matchedPreset = (Object.entries(PRESET_TO_LEVEL).find(([, lv]) => lv === meta.level)?.[0] ??
    'custom') as DifficultyPreset;

  return {
    preset: matchedPreset,
    level: meta.level,
    operations: [...meta.operations],
    minNumber: meta.minNumber,
    maxNumber: meta.maxNumber,
    allowNegatives: meta.allowNegatives,
  };
}

export function buildRoomSettingsFromLevel(level: number, current?: Partial<RoomSettings>): RoomSettings {
  const meta = getDifficultyMeta(level);
  const matchedPreset = (Object.entries(PRESET_TO_LEVEL).find(([, lv]) => lv === meta.level)?.[0] ??
    'custom') as DifficultyPreset;

  return {
    level: meta.level,
    preset: matchedPreset,
    operations: current?.operations && current.operations.length > 0 ? [...current.operations] : [...meta.operations],
    minNumber: meta.minNumber,
    maxNumber: meta.maxNumber,
    allowNegatives: meta.allowNegatives,
    durationSec: current?.durationSec ?? 60,
  };
}

export const DIFFICULTY_PRESETS: Record<Exclude<DifficultyPreset, 'custom'>, DifficultyConfig> = {
  easy: buildDifficultyFromLevel(PRESET_TO_LEVEL.easy),
  medium: buildDifficultyFromLevel(PRESET_TO_LEVEL.medium),
  hard: buildDifficultyFromLevel(PRESET_TO_LEVEL.hard),
  extreme: buildDifficultyFromLevel(PRESET_TO_LEVEL.extreme),
  insane: buildDifficultyFromLevel(PRESET_TO_LEVEL.insane),
};

function randInt(min: number, max: number): number {
  const low = Math.ceil(Math.min(min, max));
  const high = Math.floor(Math.max(min, max));
  return Math.floor(Math.random() * (high - low + 1)) + low;
}

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function formatOperand(n: number): string {
  return n < 0 ? `(${n})` : `${n}`;
}

function generateChoices(correct: number, allowNegatives: boolean, level: number): number[] {
  const choices = new Set<number>([correct]);
  const hardOffsets =
    level >= 15
      ? [-1000, -500, -250, -100, -50, -20, -10, 10, 20, 50, 100, 250, 500, 1000, -12, 12]
      : level >= 7
        ? [-100, -50, -30, -20, -10, 10, 20, 30, 50, 100, -12, 12, -8, 8, -4, 4]
        : [-10, -5, -3, -2, -1, 1, 2, 3, 5, 10, 4, -4, 6, -6, 12, -12];

  let attempts = 0;
  while (choices.size < 4 && attempts < 70) {
    attempts++;
    let candidate: number;
    if (attempts < 35) {
      candidate = correct + pickRandom(hardOffsets);
    } else {
      const spread = Math.max(10, Math.round(Math.abs(correct) * 0.25));
      candidate = correct + randInt(-spread, spread);
    }
    if (!allowNegatives && candidate < 0) {
      candidate = Math.abs(candidate) + randInt(1, 5);
    }
    if (candidate !== correct) {
      choices.add(candidate);
    }
  }

  let fallback = level >= 6 ? 10 : 1;
  while (choices.size < 4) {
    const cand = correct + fallback;
    if (cand !== correct) choices.add(cand);
    fallback += level >= 6 ? 10 : 1;
  }

  const arr = Array.from(choices);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function pickWeightedOperation(
  ops: MathOperation[],
  topicWeights?: Partial<Record<MathOperation, number>>
): MathOperation {
  if (!topicWeights) {
    return pickRandom(ops);
  }
  const weighted = ops.map((op) => ({
    op,
    weight: Math.max(0.25, topicWeights[op] ?? 1),
  }));
  const totalWeight = weighted.reduce((sum, item) => sum + item.weight, 0);
  if (totalWeight <= 0) {
    return pickRandom(ops);
  }
  let roll = Math.random() * totalWeight;
  for (const item of weighted) {
    roll -= item.weight;
    if (roll <= 0) return item.op;
  }
  return weighted[weighted.length - 1].op;
}

export function generateQuestion(
  config: Pick<DifficultyConfig, 'operations' | 'level' | 'minNumber' | 'maxNumber' | 'allowNegatives'>,
  topicWeights?: Partial<Record<MathOperation, number>>
): MathQuestion {
  const ops: MathOperation[] = config.operations.length > 0 ? config.operations : ['add'];
  const op = pickWeightedOperation(ops, topicWeights);
  const level = Math.max(1, Math.min(MAX_DIFFICULTY_LEVEL, config.level || 1));

  const minN = Math.max(1, config.minNumber);
  const maxN = Math.max(minN + 3, config.maxNumber);

  const maybeNeg = (val: number, prob = 0.35): number => {
    if (!config.allowNegatives) return val;
    return Math.random() < prob ? -val : val;
  };

  let expression = '';
  let answer = 0;

  switch (op) {
    case 'add': {
      if (level >= 15) {
        const a = maybeNeg(randInt(minN, maxN));
        const b = maybeNeg(randInt(minN, maxN));
        const c = maybeNeg(randInt(Math.round(minN * 0.6), Math.round(maxN * 0.8)));
        const d = maybeNeg(randInt(Math.round(minN * 0.4), Math.round(maxN * 0.6)));
        answer = a + b + c + d;
        expression = `${formatOperand(a)} + ${formatOperand(b)} + ${formatOperand(c)} + ${formatOperand(d)}`;
      } else if (level >= 8) {
        const a = maybeNeg(randInt(minN, maxN));
        const b = maybeNeg(randInt(minN, maxN));
        const c = maybeNeg(randInt(Math.round(minN * 0.5), Math.round(maxN * 0.7)));
        answer = a + b + c;
        expression = `${formatOperand(a)} + ${formatOperand(b)} + ${formatOperand(c)}`;
      } else {
        const a = maybeNeg(randInt(minN, maxN));
        const b = maybeNeg(randInt(minN, maxN));
        answer = a + b;
        expression = `${formatOperand(a)} + ${formatOperand(b)}`;
      }
      break;
    }

    case 'subtract': {
      if (level >= 15) {
        const a = maybeNeg(randInt(minN, maxN));
        const b = maybeNeg(randInt(minN, maxN));
        const c = maybeNeg(randInt(Math.round(minN * 0.5), Math.round(maxN * 0.75)));
        const d = maybeNeg(randInt(Math.round(minN * 0.3), Math.round(maxN * 0.5)));
        answer = a - b - c - d;
        expression = `${formatOperand(a)} − ${formatOperand(b)} − ${formatOperand(c)} − ${formatOperand(d)}`;
      } else if (level >= 8) {
        const a = maybeNeg(randInt(minN, maxN));
        const b = maybeNeg(randInt(minN, maxN));
        const c = maybeNeg(randInt(Math.round(minN * 0.4), Math.round(maxN * 0.6)));
        answer = a - b - c;
        expression = `${formatOperand(a)} − ${formatOperand(b)} − ${formatOperand(c)}`;
      } else {
        let a = maybeNeg(randInt(minN, maxN));
        let b = maybeNeg(randInt(minN, maxN));
        if (!config.allowNegatives && b > a) {
          [a, b] = [b, a];
        }
        answer = a - b;
        expression = `${formatOperand(a)} − ${formatOperand(b)}`;
      }
      break;
    }

    case 'multiply': {
      if (level >= 11) {
        const tier = level - 10; // 1..10
        const aMin = 25 + tier * 12;
        const aMax = 110 + tier * 45;
        const bMin = level >= 16 ? 22 + (tier - 5) * 8 : 14 + tier * 3;
        const bMax = level >= 16 ? 95 + (tier - 5) * 18 : 45 + tier * 10;
        const a = maybeNeg(randInt(aMin, aMax), 0.3);
        const b = maybeNeg(randInt(bMin, bMax), 0.25);
        answer = a * b;
        expression = `${formatOperand(a)} × ${formatOperand(b)}`;
      } else {
        const mulFloor = level >= 7 ? 12 : Math.min(minN, 12);
        const mulMaxA =
          level >= 9
            ? Math.min(125, Math.max(45, Math.round(maxN * 0.14)))
            : level >= 7
              ? Math.min(65, Math.max(25, Math.round(maxN * 0.22)))
              : Math.min(35, Math.max(10, Math.round(maxN * 0.35)));
        const mulMaxB =
          level >= 9
            ? Math.min(85, Math.max(30, Math.round(maxN * 0.1)))
            : level >= 7
              ? Math.min(35, Math.max(18, Math.round(maxN * 0.14)))
              : Math.min(18, Math.max(9, Math.round(maxN * 0.28)));

        const a = maybeNeg(randInt(Math.min(mulFloor, mulMaxA - 2), mulMaxA), 0.28);
        const b = maybeNeg(randInt(level >= 7 ? 11 : 2, Math.max(4, mulMaxB)), 0.22);
        answer = a * b;
        expression = `${formatOperand(a)} × ${formatOperand(b)}`;
      }
      break;
    }

    case 'divide': {
      if (level >= 11) {
        const tier = level - 10;
        const divMin = 12 + tier * 2;
        const divMax = 45 + tier * 7;
        const qMin = 20 + tier * 5;
        const qMax = 95 + tier * 16;
        const divisor = maybeNeg(randInt(divMin, divMax), 0.25);
        const quotient = maybeNeg(randInt(qMin, qMax), 0.3);
        const dividend = divisor * quotient;
        answer = quotient;
        expression = `${formatOperand(dividend)} ÷ ${formatOperand(divisor)}`;
      } else {
        const divMin = level >= 7 ? 7 : 2;
        const divMax =
          level >= 9
            ? Math.min(48, Math.max(18, Math.round(maxN * 0.06)))
            : level >= 6
              ? Math.min(28, Math.max(12, Math.round(maxN * 0.12)))
              : Math.min(15, Math.max(6, Math.round(maxN * 0.3)));

        const qMax =
          level >= 9
            ? Math.min(95, Math.max(25, Math.round(maxN * 0.12)))
            : level >= 6
              ? Math.min(45, Math.max(15, Math.round(maxN * 0.2)))
              : Math.min(18, Math.max(6, Math.round(maxN * 0.35)));

        const divisor = maybeNeg(randInt(divMin, Math.max(divMin + 2, divMax)), 0.22);
        const quotient = maybeNeg(randInt(level >= 6 ? 11 : 2, Math.max(6, qMax)), 0.28);
        const dividend = divisor * quotient;
        answer = quotient;
        expression = `${formatOperand(dividend)} ÷ ${formatOperand(divisor)}`;
      }
      break;
    }

    case 'square': {
      if (level >= 15 && Math.random() < 0.32) {
        const p4Cap = level >= 18 ? 14 : 10;
        const base = randInt(4, p4Cap);
        answer = base * base * base * base;
        expression = `${base}⁴`;
      } else if (level >= 11 && Math.random() < 0.45) {
        const cubeMin = level >= 16 ? 12 : 8;
        const cubeCap = level >= 18 ? 32 : level >= 14 ? 26 : 22;
        const base = randInt(cubeMin, cubeCap);
        answer = base * base * base;
        expression = `${base}³`;
      } else if (level >= 11) {
        const tier = level - 10;
        const sqMin = 25 + tier * 4;
        const sqCap = 60 + tier * 7;
        const base = randInt(sqMin, sqCap);
        answer = base * base;
        expression = `${base}²`;
      } else if (level >= 7 && Math.random() < 0.42) {
        const cubeCap = level >= 9 ? 19 : 13;
        const base = randInt(4, cubeCap);
        answer = base * base * base;
        expression = `${base}³`;
      } else {
        const sqMin = level >= 7 ? 13 : 3;
        const sqCap =
          level >= 9
            ? 55
            : level >= 7
              ? 35
              : Math.min(24, Math.max(8, Math.round(maxN * 0.4)));
        const base = randInt(Math.min(sqMin, sqCap - 2), sqCap);
        answer = base * base;
        expression = `${base}²`;
      }
      break;
    }

    case 'mixed': {
      if (level >= 14) {
        const variant = randInt(1, 3);
        const tier = level - 13; // 1..7
        if (variant === 1) {
          const a = randInt(18 + tier * 3, 42 + tier * 6);
          const b = randInt(12 + tier * 2, 28 + tier * 4);
          const c = randInt(14 + tier * 2, 34 + tier * 5);
          const d = randInt(9, 22 + tier * 2);
          const e = randInt(45, 250 + tier * 45);
          answer = a * b - c * d + e;
          expression = `${a} × ${b} − ${c} × ${d} + ${e}`;
        } else if (variant === 2) {
          const a = randInt(16 + tier * 2, 32 + tier * 4);
          const b = randInt(12, 24 + tier * 3);
          const c = randInt(9, 18 + tier * 2);
          const d = randInt(6, 12 + tier);
          answer = a * a + b * c - d * d;
          expression = `${a}² + ${b} × ${c} − ${d}²`;
        } else {
          const d = randInt(12, 24 + tier * 3);
          const q = randInt(18, 45 + tier * 6);
          const target = d * q;
          const a = randInt(14, 30 + tier * 3);
          const b = Math.max(3, Math.floor((target - 25) / a));
          const c = target - a * b;
          const bonus = randInt(25, 160 + tier * 30);
          answer = q + bonus;
          expression = `(${a} × ${b} ${c >= 0 ? `+ ${c}` : `− ${Math.abs(c)}`}) ÷ ${d} + ${bonus}`;
        }
      } else if (level >= 9) {
        const scale = level >= 11 ? 1.45 : 1;
        const variant = randInt(1, 3);
        if (variant === 1) {
          const a = randInt(Math.round(12 * scale), Math.round(32 * scale));
          const b = randInt(Math.round(6 * scale), Math.round(19 * scale));
          const c = randInt(Math.round(11 * scale), Math.round(28 * scale));
          const d = randInt(Math.round(5 * scale), Math.round(16 * scale));
          answer = a * b - c * d;
          expression = `${a} × ${b} − ${c} × ${d}`;
        } else if (variant === 2) {
          const a = randInt(Math.round(11 * scale), Math.round(25 * scale));
          const b = randInt(Math.round(8 * scale), Math.round(22 * scale));
          const c = randInt(Math.round(6 * scale), Math.round(15 * scale));
          const d = randInt(Math.round(15 * scale), Math.round(95 * scale));
          answer = a * a + b * c - d;
          expression = `${a}² + ${b} × ${c} − ${d}`;
        } else {
          const d = randInt(Math.round(6 * scale), Math.round(24 * scale));
          const q = randInt(Math.round(12 * scale), Math.round(42 * scale));
          const target = d * q;
          const a = randInt(Math.round(8 * scale), Math.round(24 * scale));
          const b = Math.max(2, Math.floor((target - 15) / a));
          const c = target - a * b;
          answer = q;
          expression = `(${a} × ${b} ${c >= 0 ? `+ ${c}` : `− ${Math.abs(c)}`}) ÷ ${d}`;
        }
      } else if (level >= 6) {
        const variant = randInt(1, 2);
        if (variant === 1) {
          const a = randInt(8, 28);
          const b = randInt(7, 25);
          const c = randInt(14, 32);
          const d = randInt(3, 12);
          answer = (a + b) * (c - d);
          expression = `(${a} + ${b}) × (${c} − ${d})`;
        } else {
          const a = randInt(9, 22);
          const b = randInt(6, 18);
          const c = randInt(4, 14);
          answer = a * a - b * c;
          expression = `${a}² − ${b} × ${c}`;
        }
      } else {
        const smallCap = Math.min(18, Math.max(7, Math.round(maxN * 0.35)));
        const a = randInt(3, smallCap);
        const b = randInt(3, smallCap);
        const c = randInt(2, Math.min(12, smallCap));
        if (Math.random() < 0.5) {
          answer = (a + b) * c;
          expression = `(${a} + ${b}) × ${c}`;
        } else {
          answer = a * c + b;
          expression = `${a} × ${c} + ${b}`;
        }
      }
      break;
    }

    case 'percent': {
      const easyPercents = [10, 20, 25, 50, 75];
      const mediumPercents = [5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 80, 90];
      const hardPercents = [12, 15, 18, 24, 35, 45, 55, 65, 85, 120, 150];
      const extremePercents = [14, 16, 22, 28, 32, 36, 48, 64, 72, 115, 135, 175, 225, 240];
      const pct =
        level >= 11
          ? pickRandom(extremePercents)
          : level >= 7
            ? pickRandom(hardPercents)
            : level >= 4
              ? pickRandom(mediumPercents)
              : pickRandom(easyPercents);
      // Pick a base so (pct * base) / 100 is always an exact integer
      const step = pct % 25 === 0 ? 4 : pct % 10 === 0 ? 10 : pct % 5 === 0 ? 20 : 25;
      const multMin = level >= 11 ? 8 + (level - 10) * 2 : level >= 7 ? 3 : 1;
      const multMax = level >= 11 ? 35 + (level - 10) * 8 : level >= 7 ? 24 : 12;
      const mult = randInt(multMin, multMax);
      const base = step * mult;
      answer = Math.round((pct * base) / 100);
      expression = `${pct}% of ${base}`;
      break;
    }

    case 'algebra': {
      // Find x in linear equations scaled by level
      if (level >= 15) {
        const tier = level - 14; // 1..6
        const x = maybeNeg(randInt(9, 45 + tier * 10), 0.35);
        if (Math.random() < 0.5) {
          // Two-sided linear equation: a*x + b = c*x + rhsConst (with a != c)
          const c = randInt(3, 12 + tier * 2);
          const a = c + randInt(4, 14 + tier * 2);
          const b = randInt(12, 80 + tier * 25);
          const rhsConst = (a - c) * x + b;
          answer = x;
          expression =
            rhsConst >= 0
              ? `${a}x + ${b} = ${c}x + ${rhsConst}`
              : `${a}x + ${b} = ${c}x − ${Math.abs(rhsConst)}`;
        } else {
          // Distributive equation: a(x + b) + d = rhs
          const a = randInt(5, 14 + tier * 2);
          const b = randInt(4, 18 + tier * 3);
          const d = randInt(10, 60 + tier * 20);
          const rhs = a * (x + b) + d;
          answer = x;
          expression = `${a}(x + ${b}) + ${d} = ${rhs}`;
        }
      } else if (level >= 11) {
        const tier = level - 10; // 1..4
        const x = maybeNeg(randInt(8, 35 + tier * 8), 0.3);
        const a = randInt(8, 18 + tier * 3);
        const b = randInt(15, 75 + tier * 25);
        const addSign = Math.random() < 0.5;
        const rhs = addSign ? a * x + b : a * x - b;
        answer = x;
        expression = addSign ? `${a}x + ${b} = ${rhs}` : `${a}x − ${b} = ${rhs}`;
      } else {
        const x = maybeNeg(randInt(level >= 6 ? 4 : 2, level >= 8 ? 35 : level >= 5 ? 20 : 12), 0.25);
        if (level <= 3) {
          const b = randInt(3, 25);
          const rhs = x + b;
          answer = x;
          expression = `x + ${b} = ${rhs}`;
        } else if (level <= 6) {
          const a = randInt(2, 9);
          const b = randInt(2, 24);
          const rhs = a * x + b;
          answer = x;
          expression = `${a}x + ${b} = ${rhs}`;
        } else {
          const a = randInt(4, 15);
          const b = randInt(5, 45);
          const addSign = Math.random() < 0.5;
          const rhs = addSign ? a * x + b : a * x - b;
          answer = x;
          expression = addSign ? `${a}x + ${b} = ${rhs}` : `${a}x − ${b} = ${rhs}`;
        }
      }
      break;
    }

    case 'word': {
      const units = ['meters', 'centimeters', 'feet', 'inches'];
      const u = pickRandom(units);
      const sqUnit = u === 'feet' ? 'square feet' : `square ${u}`;
      const cuUnit = u === 'feet' ? 'cubic feet' : `cubic ${u}`;
      const names = ['Maya', 'Leo', 'Sofia', 'Noah', 'Elena', 'Marcus', 'Aria', 'Liam'];
      const n1 = pickRandom(names);
      const n2 = pickRandom(names.filter((n) => n !== n1));

      const templates: Array<() => { expr: string; ans: number; unit: string; summary: string }> = [];

      // 1. Triangle Area (Geometry)
      templates.push(() => {
        const minDim = level >= 12 ? 18 : level >= 7 ? 9 : level >= 4 ? 5 : 3;
        const maxDim = level >= 14 ? 80 : level >= 8 ? 36 : level >= 5 ? 20 : 12;
        const base = randInt(minDim, maxDim);
        let height = randInt(minDim, maxDim);
        if ((base * height) % 2 !== 0) {
          height += 1;
        }
        const area = (base * height) / 2;
        return {
          expr: `A triangle has a base length of ${base} ${u} and a height of ${height} ${u}. Given that the area of a triangle can be determined by multiplying one-half times the length of the base times the height, calculate the area of the triangle.`,
          ans: area,
          unit: sqUnit,
          summary: `Triangle area: ½ × ${base} × ${height}`,
        };
      });

      // 2. Distance, Speed & Time (Motion)
      templates.push(() => {
        const speed = randInt(
          level >= 12 ? 65 : level >= 7 ? 45 : 25,
          level >= 12 ? 160 : level >= 7 ? 85 : 65
        );
        const hours = randInt(
          level >= 12 ? 5 : level >= 6 ? 3 : 2,
          level >= 12 ? 18 : level >= 8 ? 9 : 6
        );
        const findTime = Math.random() < 0.45;
        const distance = speed * hours;
        if (findTime) {
          return {
            expr: `A train travels at a steady speed of ${speed} miles per hour for a total distance of ${distance} miles. Given that time equals distance divided by speed, how many hours does the trip take?`,
            ans: hours,
            unit: 'hours',
            summary: `Travel time: ${distance} ÷ ${speed}`,
          };
        }
        return {
          expr: `A cyclist rides at a constant speed of ${speed} kilometers per hour for ${hours} hours. Calculate the total distance traveled.`,
          ans: distance,
          unit: 'kilometers',
          summary: `Distance: ${speed} × ${hours}`,
        };
      });

      // 3. Shopping, Total Cost & Change (Money)
      templates.push(() => {
        const item = pickRandom(['notebooks', 'tickets', 'sandwiches', 'books', 'plants']);
        const price = randInt(
          level >= 12 ? 14 : level >= 6 ? 7 : 3,
          level >= 12 ? 48 : level >= 8 ? 24 : 14
        );
        const qty = randInt(
          level >= 12 ? 7 : level >= 6 ? 4 : 2,
          level >= 12 ? 26 : level >= 8 ? 14 : 8
        );
        const cost = price * qty;
        const billOptions = [20, 50, 100, 150, 200, 300, 500, 1000, 1500, 2000];
        const paid = billOptions.find((b) => b >= cost + 5) ?? cost + 25;
        if (Math.random() < 0.5) {
          return {
            expr: `${n1} buys ${qty} ${item} at $${price} each and pays with $${paid}. How much change should ${n1} receive?`,
            ans: paid - cost,
            unit: 'dollars',
            summary: `Change: $${paid} − (${qty} × $${price})`,
          };
        }
        const extra = randInt(4, level >= 12 ? 95 : 25);
        return {
          expr: `${n1} buys ${qty} ${item} that cost $${price} each, plus a single tote bag for $${extra}. What is the total cost?`,
          ans: cost + extra,
          unit: 'dollars',
          summary: `Total cost: (${qty} × $${price}) + $${extra}`,
        };
      });

      // 4. Discount & Sale Price (Percentages)
      templates.push(() => {
        const pct = pickRandom(
          level >= 12
            ? [12, 15, 18, 24, 25, 32, 35, 45, 65]
            : level >= 6
              ? [15, 20, 25, 30, 35, 40]
              : [10, 20, 25, 50]
        );
        const step = pct % 25 === 0 ? 4 : pct % 10 === 0 ? 10 : pct % 5 === 0 ? 20 : 25;
        const origPrice =
          step * randInt(level >= 12 ? 10 : level >= 7 ? 5 : 2, level >= 12 ? 40 : level >= 7 ? 16 : 9);
        const discount = Math.round((origPrice * pct) / 100);
        const finalPrice = origPrice - discount;
        return {
          expr: `A jacket normally priced at $${origPrice} is on sale for ${pct}% off. What is the final sale price of the jacket?`,
          ans: finalPrice,
          unit: 'dollars',
          summary: `Sale price: $${origPrice} − ${pct}%`,
        };
      });

      // 5. Work Rate & Production
      templates.push(() => {
        const rate = randInt(
          level >= 12 ? 22 : level >= 6 ? 12 : 4,
          level >= 12 ? 75 : level >= 8 ? 35 : 18
        );
        const mins = randInt(
          level >= 12 ? 9 : level >= 6 ? 6 : 3,
          level >= 12 ? 32 : level >= 8 ? 18 : 12
        );
        if (level >= 6 && Math.random() < 0.5) {
          const rate2 = randInt(level >= 12 ? 18 : 8, level >= 12 ? 65 : 25);
          return {
            expr: `Machine A produces ${rate} parts per minute and Machine B produces ${rate2} parts per minute. Working together for ${mins} minutes, how many total parts do both machines produce?`,
            ans: (rate + rate2) * mins,
            unit: 'parts',
            summary: `Combined work: (${rate} + ${rate2}) × ${mins}`,
          };
        }
        return {
          expr: `A bakery oven bakes ${rate} loaves of bread every hour. How many loaves will it bake in ${mins} hours?`,
          ans: rate * mins,
          unit: 'loaves',
          summary: `Total loaves: ${rate} × ${mins}`,
        };
      });

      // 6. Ratios & Recipe Scaling
      templates.push(() => {
        const baseItems = randInt(2, level >= 12 ? 12 : 6);
        const factor = randInt(level >= 12 ? 6 : level >= 6 ? 4 : 2, level >= 12 ? 24 : level >= 8 ? 14 : 7);
        const baseBatch = randInt(4, level >= 12 ? 18 : 12);
        const targetBatch = baseBatch * factor;
        return {
          expr: `A recipe uses ${baseItems} cups of flour to make ${baseBatch} muffins. At this same rate, how many cups of flour are needed to make ${targetBatch} muffins?`,
          ans: baseItems * factor,
          unit: 'cups',
          summary: `Scaled recipe: ${baseItems} × (${targetBatch} ÷ ${baseBatch})`,
        };
      });

      // 7. Time & Unit Conversions
      templates.push(() => {
        const hours = randInt(level >= 12 ? 6 : 2, level >= 12 ? 24 : level >= 7 ? 12 : 6);
        const extraMins = randInt(5, 55);
        return {
          expr: `A movie marathon lasts ${hours} hours and ${extraMins} minutes. Given that there are 60 minutes in 1 hour, what is the total length in minutes?`,
          ans: hours * 60 + extraMins,
          unit: 'minutes',
          summary: `Total minutes: (${hours} × 60) + ${extraMins}`,
        };
      });

      // 8. Combinations & Counting Outcomes
      templates.push(() => {
        const shirts = randInt(3, level >= 12 ? 20 : level >= 7 ? 14 : 8);
        const pants = randInt(3, level >= 12 ? 18 : level >= 7 ? 12 : 7);
        if (level >= 6) {
          const shoes = randInt(2, level >= 12 ? 9 : 5);
          return {
            expr: `${n1} has ${shirts} shirts, ${pants} pairs of pants, and ${shoes} pairs of shoes. How many different outfits (1 shirt, 1 pair of pants, and 1 pair of shoes) can ${n1} wear?`,
            ans: shirts * pants * shoes,
            unit: 'outfits',
            summary: `Outfits: ${shirts} × ${pants} × ${shoes}`,
          };
        }
        return {
          expr: `An ice cream shop offers ${shirts} flavors and ${pants} different toppings. How many combinations of 1 flavor and 1 topping can you order?`,
          ans: shirts * pants,
          unit: 'combinations',
          summary: `Combos: ${shirts} × ${pants}`,
        };
      });

      // 9. Averages & Missing Test Score (Level 4+)
      if (level >= 4) {
        templates.push(() => {
          const targetAvg = randInt(78, 94);
          const s1 = targetAvg + randInt(-6, 4);
          const s2 = targetAvg + randInt(-5, 5);
          const s3 = targetAvg + randInt(-4, 6);
          const needed = targetAvg * 4 - (s1 + s2 + s3);
          if (needed >= 50 && needed <= 100) {
            return {
              expr: `${n1}'s first 3 quiz scores are ${s1}, ${s2}, and ${s3}. What score does ${n1} need on the 4th quiz so the average of all 4 quizzes is ${targetAvg}?`,
              ans: needed,
              unit: 'points',
              summary: `4th score: (4 × ${targetAvg}) − (${s1} + ${s2} + ${s3})`,
            };
          }
          const avgBase = randInt(12, level >= 12 ? 120 : 45);
          const d1 = randInt(2, level >= 12 ? 25 : 9);
          return {
            expr: `Three boxes weigh ${avgBase - d1} pounds, ${avgBase} pounds, and ${avgBase + d1} pounds. What is the average weight of a box?`,
            ans: avgBase,
            unit: 'pounds',
            summary: `Average weight: (${avgBase - d1} + ${avgBase} + ${avgBase + d1}) ÷ 3`,
          };
        });
      }

      // 10. Sum & Difference / Consecutive Integers Puzzle (Level 5+)
      if (level >= 5) {
        templates.push(() => {
          if (Math.random() < 0.5) {
            const middle = randInt(
              level >= 12 ? 60 : level >= 8 ? 25 : 8,
              level >= 12 ? 280 : level >= 8 ? 95 : 35
            );
            const sum = middle * 3;
            return {
              expr: `The sum of three consecutive whole numbers is ${sum}. What is the largest of the three numbers?`,
              ans: middle + 1,
              unit: '',
              summary: `Largest of 3 consecutive summing to ${sum}`,
            };
          }
          const smaller = randInt(8, level >= 12 ? 160 : level >= 8 ? 55 : 25);
          const diff = randInt(4, level >= 12 ? 90 : level >= 8 ? 30 : 16);
          const larger = smaller + diff;
          const sum = smaller + larger;
          return {
            expr: `The sum of two numbers is ${sum}, and their difference is ${diff}. What is the larger number?`,
            ans: larger,
            unit: '',
            summary: `Larger number: (${sum} + ${diff}) ÷ 2`,
          };
        });
      }

      // 11. Age Word Problem (Level 5+)
      if (level >= 5) {
        templates.push(() => {
          const younger = randInt(5, level >= 12 ? 28 : 18);
          const mult = randInt(2, level >= 12 ? 6 : 4);
          const older = younger * mult;
          const yearsAhead = randInt(3, level >= 12 ? 25 : 12);
          return {
            expr: `${n1} is ${mult} times as old as ${n2}. If ${n2} is ${younger} years old today, how old will ${n1} be in ${yearsAhead} years?`,
            ans: older + yearsAhead,
            unit: 'years old',
            summary: `${n1}'s future age: (${mult} × ${younger}) + ${yearsAhead}`,
          };
        });
      }

      // 12. Rectangle Area & Prism Volume & Pythagorean (Level 5+)
      templates.push(() => {
        const minSide = level >= 12 ? 24 : level >= 7 ? 12 : level >= 4 ? 6 : 3;
        const maxSide = level >= 12 ? 95 : level >= 8 ? 40 : level >= 5 ? 24 : 12;
        const length = randInt(minSide, maxSide);
        const width = randInt(minSide, Math.max(minSide + 2, Math.round(maxSide * 0.75)));
        return {
          expr: `A rectangular courtyard has a length of ${length} ${u} and a width of ${width} ${u}. Given that area equals length times width, calculate its area.`,
          ans: length * width,
          unit: sqUnit,
          summary: `Rectangle area: ${length} × ${width}`,
        };
      });

      if (level >= 6) {
        templates.push(() => {
          const l = randInt(level >= 12 ? 9 : 4, level >= 12 ? 28 : level >= 9 ? 16 : 10);
          const w = randInt(level >= 12 ? 7 : 3, level >= 12 ? 20 : level >= 9 ? 12 : 8);
          const h = randInt(level >= 12 ? 5 : 2, level >= 12 ? 16 : level >= 9 ? 10 : 7);
          return {
            expr: `A cargo crate is ${l} ${u} long, ${w} ${u} wide, and ${h} ${u} tall. Calculate its total volume.`,
            ans: l * w * h,
            unit: cuUnit,
            summary: `Crate volume: ${l} × ${w} × ${h}`,
          };
        });
      }

      if (level >= 7) {
        templates.push(() => {
          const triples: [number, number, number][] = [
            [3, 4, 5],
            [5, 12, 13],
            [8, 15, 17],
            [7, 24, 25],
            [9, 40, 41],
          ];
          const [ba, bb, bc] = pickRandom(triples);
          const scale = level >= 12 ? randInt(3, 8) : level >= 9 ? randInt(2, 4) : randInt(1, 2);
          const a = ba * scale;
          const b = bb * scale;
          const c = bc * scale;
          return {
            expr: `A ladder leans against a wall forming a right triangle with a base of ${a} ${u} and a height of ${b} ${u}. Given that a² + b² = c², calculate the length of the ladder c.`,
            ans: c,
            unit: u,
            summary: `Ladder length: √(${a}² + ${b}²)`,
          };
        });
      }

      const chosen = pickRandom(templates)();

      return {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        expression: chosen.expr,
        answer: chosen.ans,
        choices: generateChoices(chosen.ans, false, level),
        operation: 'word',
        promptType: 'word',
        unit: chosen.unit || undefined,
        shortSummary: chosen.summary,
      };
    }
  }

  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    expression,
    answer,
    choices: generateChoices(answer, config.allowNegatives || answer < 0, level),
    operation: op,
    promptType: 'equation',
  };
}

export function generateHardPresetQuestion(
  preset: AdminHardQuestionPreset,
  custom?: AdminCustomQuestionPayload | null
): MathQuestion {
  const id = `admin-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  if (preset === 'custom' && custom && custom.expression.trim() && Number.isFinite(custom.answer)) {
    return {
      id,
      expression: custom.expression.trim(),
      answer: custom.answer,
      choices: generateChoices(Math.round(custom.answer), custom.answer < 0, 20),
      operation: 'percent',
      promptType: 'word',
      unit: custom.unit?.trim() || undefined,
      shortSummary: custom.expression.trim(),
    };
  }

  if (preset === 'transcendent_percent') {
    const round2 = (n: number) => Math.round(n * 100) / 100;
    const base = randInt(417, 4893);
    const variant = randInt(1, 5);
    let expr = '';
    let ans = 0;

    if (variant === 1) {
      ans = round2((Math.PI / 100) * base);
      expr = `Round to 2 decimal places: What is π% of ${base}? (π ≈ 3.14159)`;
    } else if (variant === 2) {
      ans = round2((Math.E / 100) * base);
      expr = `Round to 2 decimal places: What is e% of ${base}? (e ≈ 2.71828)`;
    } else if (variant === 3) {
      const piSqPct = Math.PI * Math.PI;
      ans = round2((piSqPct / 100) * base);
      expr = `Round to 2 decimal places: What is (π²)% of ${base}? (π ≈ 3.14159)`;
    } else if (variant === 4) {
      const phi = (1 + Math.sqrt(5)) / 2;
      const pct = phi * Math.E;
      ans = round2((pct / 100) * base);
      expr = `Round to 2 decimal places: What is (φ × e)% of ${base}? (φ ≈ 1.61803, e ≈ 2.71828)`;
    } else {
      const k = randInt(17, 89);
      const pct = Math.PI * Math.sqrt(2) + Math.log(k);
      ans = round2((pct / 100) * base);
      expr = `Round to 2 decimal places: What is (π√2 + ln ${k})% of ${base}?`;
    }

    return {
      id,
      expression: expr,
      answer: ans,
      choices: generateChoices(Math.round(ans), false, 20),
      operation: 'percent',
      promptType: 'word',
      shortSummary: expr,
    };
  }

  if (preset === 'insane_algebra') {
    const x = pickRandom([-1, 1]) * randInt(19, 87);
    const a = randInt(14, 37);
    const b = randInt(7, 23);
    const c = randInt(11, 29);
    const d = randInt(3, 12);
    const rhs = a * (b * x + c) - d * (x - 19);
    const expression = `Solve for x: ${a}(${b}x + ${c}) − ${d}(x − 19) = ${rhs}`;
    return {
      id,
      expression,
      answer: x,
      choices: generateChoices(x, true, 20),
      operation: 'algebra',
      promptType: 'word',
      shortSummary: expression,
    };
  }

  if (preset === 'mega_multiply') {
    const a = randInt(1247, 8963);
    const b = randInt(317, 947);
    const answer = a * b;
    return {
      id,
      expression: `${a} × ${b}`,
      answer,
      choices: generateChoices(answer, false, 20),
      operation: 'multiply',
      promptType: 'equation',
    };
  }

  // transcendent_powers
  const p = randInt(13, 27);
  const q = randInt(18, 39);
  const r = randInt(31, 79);
  const answer = p * p * p * p - q * q * q + r * r;
  return {
    id,
    expression: `${p}⁴ − ${q}³ + ${r}²`,
    answer,
    choices: generateChoices(answer, true, 20),
    operation: 'square',
    promptType: 'equation',
  };
}

