// Pure puzzle logic (no React / three.js here).

export const SIMON_COLORS = [
  { key: 'red', name: 'أحمر', color: '#ff3b57', freq: 261.6 },
  { key: 'blue', name: 'أزرق', color: '#3b9dff', freq: 329.6 },
  { key: 'green', name: 'أخضر', color: '#3be08a', freq: 392.0 },
  { key: 'yellow', name: 'أصفر', color: '#ffd23b', freq: 523.3 },
];

export function makeSimonSequence(length: number): number[] {
  return Array.from({ length }, () => Math.floor(Math.random() * SIMON_COLORS.length));
}

/** Four different digits, e.g. "4096". */
export function makeCode(): string {
  const digits = '0123456789'.split('');
  for (let i = digits.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [digits[i], digits[j]] = [digits[j], digits[i]];
  }
  return digits.slice(0, 4).join('');
}

export const SOLVED_BOARD = [1, 2, 3, 4, 5, 6, 7, 8, 0];

export function isSolved(board: number[]): boolean {
  return board.every((v, i) => v === SOLVED_BOARD[i]);
}

/** Scramble by making random legal slides from the solved state (always solvable). */
export function makeSlidingBoard(moves: number): number[] {
  for (;;) {
    const b = [...SOLVED_BOARD];
    let blank = 8;
    let prev = -1;
    for (let k = 0; k < moves; k++) {
      const r = Math.floor(blank / 3);
      const c = blank % 3;
      const opts: number[] = [];
      if (r > 0) opts.push(blank - 3);
      if (r < 2) opts.push(blank + 3);
      if (c > 0) opts.push(blank - 1);
      if (c < 2) opts.push(blank + 1);
      const filtered = opts.filter((o) => o !== prev);
      const pick = filtered[Math.floor(Math.random() * filtered.length)];
      b[blank] = b[pick];
      b[pick] = 0;
      prev = blank;
      blank = pick;
    }
    if (!isSolved(b)) return b;
  }
}
