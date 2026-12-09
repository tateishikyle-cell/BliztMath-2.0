export interface CountdownEvalResult {
  ok: boolean;
  value?: number;
  message?: string;
  usedTileCounts?: Record<number, number>;
}

type Token = { type: 'number'; value: number } | { type: 'op'; value: string };

function tokenize(rawExpr: string): { ok: true; tokens: Token[] } | { ok: false; message: string } {
  const normalized = rawExpr
    .replace(/[×xX]/g, '*')
    .replace(/[÷]/g, '/')
    .replace(/[−–—]/g, '-')
    .trim();

  if (!normalized) {
    return { ok: false, message: 'Click tiles or type numbers and operators (+ − × ÷).' };
  }

  const tokens: Token[] = [];
  let i = 0;
  while (i < normalized.length) {
    const ch = normalized[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch >= '0' && ch <= '9') {
      let numStr = ch;
      i++;
      while (i < normalized.length && normalized[i] >= '0' && normalized[i] <= '9') {
        numStr += normalized[i];
        i++;
      }
      const val = Number(numStr);
      if (!Number.isSafeInteger(val) || val <= 0) {
        return { ok: false, message: 'Only positive whole numbers from the tiles are allowed.' };
      }
      tokens.push({ type: 'number', value: val });
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '(' || ch === ')') {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    return { ok: false, message: `Unsupported character "${ch}".` };
  }

  return { ok: true, tokens };
}

export function previewCountdownExpression(
  rawExpr: string,
  tileValues: number[]
): CountdownEvalResult {
  const tokRes = tokenize(rawExpr);
  if (!tokRes.ok) {
    return { ok: false, message: tokRes.message };
  }

  const tokens = tokRes.tokens;
  const available = new Map<number, number>();
  for (const v of tileValues) {
    available.set(v, (available.get(v) || 0) + 1);
  }
  const usedTileCounts: Record<number, number> = {};
  let pos = 0;

  const peek = (): Token | undefined => tokens[pos];
  const consume = (): Token => tokens[pos++];

  type ParseResult = { ok: true; value: number } | { ok: false; message: string };

  function parseExpression(): ParseResult {
    let left: ParseResult = parseTerm();
    if (!left.ok) return left;

    while (true) {
      const next = peek();
      if (!next || next.type !== 'op' || (next.value !== '+' && next.value !== '-')) {
        break;
      }
      consume();
      const right: ParseResult = parseTerm();
      if (!right.ok) return right;

      if (next.value === '+') {
        const sum: number = left.value + right.value;
        if (!Number.isSafeInteger(sum) || sum <= 0) {
          return { ok: false, message: 'Intermediate result is too large.' };
        }
        left = { ok: true, value: sum };
      } else {
        const diff: number = left.value - right.value;
        if (diff <= 0) {
          return {
            ok: false,
            message: `Countdown rule: subtraction cannot be zero or negative (${left.value} − ${right.value} = ${diff}).`,
          };
        }
        left = { ok: true, value: diff };
      }
    }
    return left;
  }

  function parseTerm(): ParseResult {
    let left: ParseResult = parseFactor();
    if (!left.ok) return left;

    while (true) {
      const next = peek();
      if (!next || next.type !== 'op' || (next.value !== '*' && next.value !== '/')) {
        break;
      }
      consume();
      const right: ParseResult = parseFactor();
      if (!right.ok) return right;

      if (next.value === '*') {
        const prod: number = left.value * right.value;
        if (!Number.isSafeInteger(prod) || prod <= 0) {
          return { ok: false, message: 'Intermediate product is too large.' };
        }
        left = { ok: true, value: prod };
      } else {
        if (right.value <= 0 || left.value % right.value !== 0) {
          return {
            ok: false,
            message: `Countdown rule: division must be exact (${left.value} ÷ ${right.value}).`,
          };
        }
        left = { ok: true, value: left.value / right.value };
      }
    }
    return left;
  }

  function parseFactor(): { ok: true; value: number } | { ok: false; message: string } {
    const tok = peek();
    if (!tok) {
      return { ok: false, message: 'Finish the expression to see your result.' };
    }
    if (tok.type === 'op' && tok.value === '(') {
      consume();
      const inner = parseExpression();
      if (!inner.ok) return inner;
      const close = peek();
      if (!close || close.type !== 'op' || close.value !== ')') {
        return { ok: false, message: 'Add a closing ")" parenthesis.' };
      }
      consume();
      return inner;
    }
    if (tok.type === 'number') {
      consume();
      const rem = available.get(tok.value) || 0;
      if (rem <= 0) {
        return {
          ok: false,
          message: `Number ${tok.value} is not available (each tile can only be used once).`,
        };
      }
      available.set(tok.value, rem - 1);
      usedTileCounts[tok.value] = (usedTileCounts[tok.value] || 0) + 1;
      return { ok: true, value: tok.value };
    }
    return { ok: false, message: `Unexpected "${tok.value}".` };
  }

  const res = parseExpression();
  if (!res.ok) {
    return { ok: false, message: res.message, usedTileCounts };
  }
  if (pos < tokens.length) {
    return { ok: false, message: 'Unexpected symbol at end of expression.', usedTileCounts };
  }
  return {
    ok: true,
    value: res.value,
    usedTileCounts,
  };
}

export function getCountdownPoints(diff: number): number {
  if (diff === 0) return 10;
  if (diff <= 5) return 7;
  if (diff <= 10) return 5;
  return 0;
}
