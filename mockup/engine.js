/* Infinite tic-tac-toe: rules engine for the mockup.
 *
 * Geometry. Cells sit on an integer grid. A level-k board is a 3^k x 3^k block of
 * cells. Boards are aligned so that the board holding cell (0,0) is the CENTER
 * child of its parent at every level, so nesting goes up forever and any two cells
 * share an ancestor.
 *   level-(k+1) index of a level-k unit i  = floor((i + 1) / 3)
 *   position of that unit inside its parent = (i + 1) mod 3   (0 = left/top)
 *
 * Games. Every 9x9 (a level-2 board) is one game of ultimate tic-tac-toe between two
 * players, one from each team. Taking the cell at position p of a 3x3 sends the
 * opponent to the 3x3 at position p of the same 9x9; if that 3x3 is decided, they may
 * play in any open one. Who moves first alternates by square in a checkerboard (see
 * `opener`), so neither team starts more games.
 *
 * Results. A board with three in a row goes to that side. A board that fills up with
 * no line goes to the side holding more of its squares, so with nine squares every
 * board gets a winner. A decided 9x9 is a square of its 27x27, which is a square of its
 * 81x81, and so on. Nothing above the 9x9 sends play anywhere.
 *
 * A game in progress always finishes. If a board above it was decided meanwhile, the
 * result is recorded on the 9x9 but changes nothing higher up (`fx.late`). Whether a
 * new game may start on a square is the lobby's business: see `decidedAbove`.
 */
(function (root) {
  'use strict';

  var LMAX = 12; // highest level the mockup tracks (3^12 cells per side)
  var POW = [];
  for (var i = 0; i <= LMAX + 1; i++) POW.push(Math.pow(3, i));
  var LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
  var POS = ['top-left', 'top', 'top-right', 'left', 'center', 'right', 'bottom-left', 'bottom', 'bottom-right'];

  function mod3(a) { return ((a % 3) + 3) % 3; }
  function parentIdx(i) { return Math.floor((i + 1) / 3); }
  function posIn(ix, iy) { return mod3(iy + 1) * 3 + mod3(ix + 1); }
  function other(p) { return p === 'X' ? 'O' : 'X'; }
  function childX(ix, pos) { return 3 * ix - 1 + (pos % 3); }
  function childY(iy, pos) { return 3 * iy - 1 + ((pos / 3) | 0); }
  // Who moves first in the game on the 9x9 with level-2 index (ix,iy).
  function opener(ix, iy) { return ((ix + iy) & 1) ? 'O' : 'X'; }

  function createWorld() {
    var cells = new Map();   // "x,y" -> 'X' | 'O'
    var boards = new Map();  // "k:ix,iy" -> record
    var journal = [];        // flat triples (rec|null, field|cellKey, oldValue), for undo
    var marks = [];          // journal length before each change
    var moves = 0;

    function bkey(k, ix, iy) { return k + ':' + ix + ',' + iy; }
    function peek(k, ix, iy) { return boards.get(bkey(k, ix, iy)); }
    function get(k, ix, iy) {
      var key = bkey(k, ix, iy), r = boards.get(key);
      if (!r) {
        // w: winner 'X' | 'O' | null.  n: cells played inside.
        // On 9x9s only: a: the 3x3 the next move must go to (-1: any).  t: side to move.
        r = { k: k, ix: ix, iy: iy, w: null, a: -1, t: k === 2 ? opener(ix, iy) : null, n: 0 };
        boards.set(key, r);
      }
      return r;
    }
    function set(rec, field, value) { journal.push(rec, field, rec[field]); rec[field] = value; }
    function chainFrom(k, ix, iy) {
      var xs = [], ys = [];
      xs[k] = ix; ys[k] = iy;
      for (var j = k + 1; j <= LMAX; j++) { xs[j] = parentIdx(xs[j - 1]); ys[j] = parentIdx(ys[j - 1]); }
      return { x: xs, y: ys };
    }

    // Value of the child at `pos` of the level-k board (ix,iy): a mark, or falsy.
    function childValue(k, ix, iy, pos) {
      var cx = childX(ix, pos), cy = childY(iy, pos);
      if (k === 1) return cells.get(cx + ',' + cy);
      var r = peek(k - 1, cx, cy);
      return r ? r.w : null;
    }
    function hasLine(k, ix, iy, P) {
      for (var j = 0; j < 8; j++) {
        var L = LINES[j];
        if (childValue(k, ix, iy, L[0]) === P && childValue(k, ix, iy, L[1]) === P && childValue(k, ix, iy, L[2]) === P) return true;
      }
      return false;
    }
    // A board with no line: null while any square is empty, else the side holding more.
    function fullResult(k, ix, iy) {
      var x = 0, o = 0;
      for (var p = 0; p < 9; p++) {
        var v = childValue(k, ix, iy, p);
        if (!v) return null;
        if (v === 'X') x++; else o++;
      }
      return x > o ? 'X' : 'O';
    }
    // The 3x3 the next move in this 9x9 must go to, or -1 for any open one.
    function activeChild(ix, iy) {
      var r = peek(2, ix, iy);
      if (!r || r.a < 0) return -1;
      return childValue(2, ix, iy, r.a) ? -1 : r.a;
    }
    function turn(ix, iy) { var r = peek(2, ix, iy); return r ? r.t : opener(ix, iy); }

    // Lowest level above the 9x9 (ix,iy) that is already decided, or 0.
    function decidedAbove(ix, iy) {
      for (var k = 3; k <= LMAX; k++) {
        ix = parentIdx(ix); iy = parentIdx(iy);
        var r = peek(k, ix, iy);
        if (r && r.w) return k;
      }
      return 0;
    }

    // Only the game itself is checked: the cell, its 3x3, its 9x9 and where play was sent.
    function legal(x, y) {
      if (cells.has(x + ',' + y)) return { ok: false, reason: 'taken' };
      var x1 = parentIdx(x), y1 = parentIdx(y), x2 = parentIdx(x1), y2 = parentIdx(y1);
      var r2 = peek(2, x2, y2);
      if (r2 && r2.w) return { ok: false, reason: 'over', level: 2, w: r2.w };
      var r1 = peek(1, x1, y1);
      if (r1 && r1.w) return { ok: false, reason: 'over', level: 1, w: r1.w };
      var a = activeChild(x2, y2);
      if (a >= 0 && a !== posIn(x1, y1)) return { ok: false, reason: 'sent', pos: a };
      return { ok: true, player: r2 ? r2.t : opener(x2, y2) };
    }

    // A square at level k0-1 just became `v`: decide boards upward while they resolve.
    function cascade(fx, k0, ch, v) {
      for (var k = k0; k <= LMAX; k++) {
        if (k === 3 && (fx.late = decidedAbove(ch.x[2], ch.y[2]))) return;
        var rec = get(k, ch.x[k], ch.y[k]);
        var line = hasLine(k, ch.x[k], ch.y[k], v);
        var res = line ? v : fullResult(k, ch.x[k], ch.y[k]);
        if (!res) return;
        set(rec, 'w', res); v = res;
        fx.captures.push({ level: k, ix: ch.x[k], iy: ch.y[k], pos: posIn(ch.x[k], ch.y[k]), side: res, how: line ? 'line' : 'count' });
        if (k === 2) fx.over = res;
      }
    }

    function play(x, y) {
      var L = legal(x, y);
      if (!L.ok) return null;
      var P = L.player, ch = chainFrom(0, x, y), k;
      marks.push(journal.length);
      cells.set(x + ',' + y, P);
      journal.push(null, x + ',' + y, null);
      for (k = 1; k <= LMAX; k++) { var t = get(k, ch.x[k], ch.y[k]); set(t, 'n', t.n + 1); }
      var p0 = posIn(x, y), r2 = get(2, ch.x[2], ch.y[2]);
      set(r2, 't', other(P));
      set(r2, 'a', p0);
      var fx = {
        player: P, x: x, y: y, ix: ch.x[2], iy: ch.y[2], cellPos: p0, boardPos: posIn(ch.x[1], ch.y[1]),
        captures: [], over: null, late: 0, send: null
      };
      cascade(fx, 1, ch, P);
      if (!fx.over) fx.send = { pos: p0, free: !!childValue(2, ch.x[2], ch.y[2], p0) };
      moves++;
      return fx;
    }

    // The game on 9x9 (ix,iy) goes to `side` without being played out (the other player left).
    function award(ix, iy, side) {
      var ch = chainFrom(2, ix, iy), rec = get(2, ix, iy);
      if (rec.w) return null;
      marks.push(journal.length);
      var fx = { player: side, ix: ix, iy: iy, captures: [{ level: 2, ix: ix, iy: iy, pos: posIn(ix, iy), side: side, how: 'forfeit' }], over: side, late: 0, send: null };
      set(rec, 'w', side);
      cascade(fx, 3, ch, side);
      return fx;
    }

    // Every legal cell of the game on 9x9 (ix,iy).
    function gameMoves(ix, iy) {
      var r2 = peek(2, ix, iy), out = [];
      if (r2 && r2.w) return out;
      var a = activeChild(ix, iy);
      for (var p = 0; p < 9; p++) {
        if (a >= 0 && a !== p) continue;
        if (childValue(2, ix, iy, p)) continue;
        var bx = childX(ix, p), by = childY(iy, p);
        for (var c = 0; c < 9; c++) {
          var x = childX(bx, c), y = childY(by, c);
          if (!cells.has(x + ',' + y)) out.push({ x: x, y: y });
        }
      }
      return out;
    }

    function undo() {
      if (!marks.length) return false;
      var mark = marks.pop();
      while (journal.length > mark) {
        var old = journal.pop(), field = journal.pop(), rec = journal.pop();
        if (rec === null) { cells.delete(field); moves--; } else rec[field] = old;
      }
      return true;
    }
    // Forget undo history once it is long; play is never taken back, only looked ahead.
    function trimHistory(keep) { if (marks.length > keep) { journal.length = 0; marks.length = 0; } }
    function preview(x, y) { var fx = play(x, y); if (fx) undo(); return fx; }

    function tally() {
      var out = [];
      boards.forEach(function (r) {
        if (!r.w) return;
        var row = out[r.k] || (out[r.k] = { X: 0, O: 0 });
        row[r.w]++;
      });
      return out;
    }

    return {
      cells: cells, boards: boards, peek: peek, legal: legal, play: play, award: award, undo: undo,
      preview: preview, trimHistory: trimHistory, gameMoves: gameMoves, activeChild: activeChild,
      childValue: childValue, turn: turn, decidedAbove: decidedAbove, tally: tally,
      moveCount: function () { return moves; }
    };
  }

  var api = {
    LMAX: LMAX, POW: POW, POS: POS, LINES: LINES, createWorld: createWorld,
    other: other, opener: opener, posIn: posIn, parentIdx: parentIdx, childX: childX, childY: childY
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ITTT = api;
})(typeof window !== 'undefined' ? window : this);
