// Run with: node test.js
const E = require('./engine.js');
const assert = require('assert');
const at = (b, c) => [3 * ((b % 3) - 1) - 1 + (c % 3), 3 * (((b / 3) | 0) - 1) - 1 + ((c / 3) | 0)]; // 3x3 b, cell c of the center 9x9
const tallyOf = (g, b) => { const t = { X: 0, O: 0, full: true }; for (let p = 0; p < 9; p++) { const v = g.childValue(b.level, b.ix, b.iy, p); if (v) t[v]++; else t.full = false; } return t; };
const lineOf = (g, b, side) => E.LINES.some(L => L.every(p => g.childValue(b.level, b.ix, b.iy, p) === side));
const rng = seed => () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;

// The user's example: center cell of the right 3x3 sends the opponent to the center 3x3.
let g = E.createWorld();
let fx = g.play(...at(5, 4));
assert.equal(fx.player, 'X'); assert.equal(E.POS[fx.boardPos], 'right'); assert.equal(E.POS[fx.cellPos], 'center');
assert.deepEqual(fx.send, { pos: 4, free: false });
assert.equal(g.legal(...at(4, 0)).player, 'O');
let l = g.legal(...at(5, 0)); assert.deepEqual([l.ok, l.reason, E.POS[l.pos]], [false, 'sent', 'center']);
// Neighbouring 9x9s are separate games, and who opens alternates in a checkerboard.
assert.equal(g.legal(10, 0).player, 'O'); assert.equal(g.legal(18, 0).player, 'X'); assert.equal(g.legal(10, 9).player, 'X');
assert.equal(g.legal(-10, 0).player, 'O');
assert.ok(g.undo()); assert.equal(g.cells.size, 0); assert.equal(g.moveCount(), 0);

// Play a whole game with random legal moves. It must end, and every result must follow the rules.
function playGame(g, ix, iy, rnd, check) {
  for (let n = 0; ; n++) {
    const ms = g.gameMoves(ix, iy);
    assert.ok(ms.length, 'a game with no winner yet always has a legal move');
    const m = ms[(rnd() * ms.length) | 0];
    const f = g.play(m.x, m.y); assert.ok(f, 'gameMoves returned an illegal move');
    if (check) for (const c of f.captures) {
      const t = tallyOf(g, c);
      if (c.how === 'line') assert.ok(lineOf(g, c, c.side), 'line win has a line');
      else assert.ok(t.full && t[c.side] > t[E.other(c.side)] && !lineOf(g, c, 'X') && !lineOf(g, c, 'O'), 'count win goes to the majority');
    }
    if (f.over) return f;
    assert.ok(n < 81);
  }
}
let rnd = rng(7), wins = { X: 0, O: 0 }, byCount = 0;
g = E.createWorld();
for (let i = 0; i < 4000; i++) {
  const f = playGame(g, (i % 63) - 31, ((i / 63) | 0) - 31, rnd, true);
  wins[f.over]++;
  if (f.captures.some(c => c.level === 2 && c.how === 'count')) byCount++;
}
console.log('4000 random games: X won', wins.X, 'O won', wins.O, '; decided on squares held:', byCount);
assert.ok(Math.abs(wins.X - wins.O) < 250, 'checkerboard openers keep the teams even');

// Forfeit and the cascade: O takes the middle row of the center 27x27 without playing.
g = E.createWorld();
assert.equal(g.award(0, 0, 'O').captures.length, 1);
assert.equal(g.award(-1, 0, 'O').captures.length, 1);
fx = g.award(1, 0, 'O');
assert.deepEqual(fx.captures.map(c => [c.level, c.side, c.how]), [[2, 'O', 'forfeit'], [3, 'O', 'line']]);
assert.equal(g.decidedAbove(-1, -1), 3, 'a square inside a decided 27x27 is closed');
assert.equal(g.decidedAbove(2, 0), 0, 'the next 27x27 over is not');
// A game already under way inside it still finishes, but changes nothing higher up.
fx = playGame(g, -1, -1, rng(3));
assert.ok(fx.over); assert.equal(fx.late, 3); assert.equal(g.peek(3, 0, 0).w, 'O');
assert.equal(g.legal(...at(4, 4)).reason, 'over');

// Nine games played side by side, a move at a time: the 27x27 resolves, and the games still
// running inside it finish late.
let lateSeen = 0;
for (let s = 1; s <= 60; s++) {
  g = E.createWorld(); rnd = rng(s);
  const squares = [...Array(9).keys()].map(p => [E.childX(0, p), E.childY(0, p)]);
  let decidedAt = null, live = squares.slice();
  while (live.length) {
    const [ix, iy] = live[(rnd() * live.length) | 0];
    const ms = g.gameMoves(ix, iy), m = ms[(rnd() * ms.length) | 0], f = g.play(m.x, m.y);
    if (f.captures.some(c => c.level === 3)) { assert.equal(decidedAt, null); decidedAt = g.peek(3, 0, 0).w; }
    if (f.late) { assert.ok(decidedAt); lateSeen++; }
    if (f.over) live = live.filter(q => q[0] !== ix || q[1] !== iy);
  }
  assert.ok(decidedAt, 'nine finished games always decide their 27x27');
  assert.equal(g.peek(3, 0, 0).w, decidedAt, 'a late result never changes it');
}
assert.ok(lateSeen > 0); console.log('late results seen:', lateSeen);

// Lots of games filling outward from the center; then take everything back.
g = E.createWorld(); rnd = rng(99);
const t0 = Date.now(); let games = 0;
for (let r = 0; r <= 13; r++) for (let iy = -r; iy <= r; iy++) for (let ix = -r; ix <= r; ix++) {
  if (Math.max(Math.abs(ix), Math.abs(iy)) !== r || g.decidedAbove(ix, iy)) continue;
  playGame(g, ix, iy, rnd); games++;
}
const t = g.tally();
console.log(games, 'games,', g.moveCount(), 'moves in', Date.now() - t0, 'ms; decided by size:',
  t.map((row, k) => row && k >= 2 ? (3 ** k) + ': X ' + row.X + ' O ' + row.O : null).filter(Boolean).join(' | '));
while (g.undo()); assert.equal(g.cells.size, 0); assert.equal(g.moveCount(), 0);
for (const r of g.boards.values()) assert.ok(!r.w && r.a === -1 && r.n === 0);
console.log('ALL OK');
