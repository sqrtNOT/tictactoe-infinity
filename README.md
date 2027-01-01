# Infinite tic-tac-toe

A rules mockup for a massively multiplayer, endlessly nested game of ultimate tic-tac-toe.

- Every 9×9 board is its own 1v1 game of ultimate tic-tac-toe between an X player and an O player.
- The winner of a game takes that 9×9 as one square of the 27×27 above it. That 27×27 is a square of an 81×81, and so on with no top level.
- Players stay on one team for good. You can join a waiting game, or claim an open square and wait there for an opponent.
- The page opens wherever the crowd is busiest. Simulated players fill the map so the idea can be tried alone.

## Run it

Play it online at https://sqrtnot.github.io/tictactoe-infinity/, open `mockup/index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 36205 --directory mockup
```

## Files

- `mockup/engine.js`: the rules engine (board geometry, legal moves, results cascading upward).
- `mockup/index.html`: the playable mockup: map, matchmaking lobby and simulated players.
- `mockup/test.js`: engine tests. Run them with `node mockup/test.js`.
