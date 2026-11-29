# Tumbleworks — a physics sandbox

[![make.fun](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/3dyulun/physics-sandbox-01/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/3dyulun/physics-sandbox-01/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)

**Tumbleworks** is a complete physics sandbox game for the
[make.fun "Make the best physics sandbox game" bounty](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300).
It plays offline in a desktop browser from static files — no build step, no network
requests — with keyboard and mouse.

## How to play

Build with blocks, beams, wheels, balls, balloons, rockets and bombs, then knock it
all down. Bridge the gap between the two stone ledges and roll a ball into the gold
goal ring for +100.

- **1 Grab** — drag parts around, fling to throw. **Shift-click** pins a part in place.
- **2 Block, 3 Beam** (drag from one end to the other), **4 Wheel, 5 Ball**
- **6 Balloon** — lifts whatever it is tied to. **7 Rocket** — flies on its own thrust.
- **8 Bomb** — pops about a second after you place it. **9 Erase** (or right-click).
- **Space** start / pause, **G** flips gravity, **C** clears, **D** builds the demo,
  **W** swings the wrecking ball, **H** help, **M** mute.

The physics is a small Verlet engine written for this game (particles and distance
constraints), so towers stack, beams bend and snap under load, wheels roll, and
balloons really lift. All art is drawn on canvas and all sounds are synthesised with
WebAudio — no copied assets.

## Play it

Serve the game locally and open it in a desktop browser:

```sh
node serve.ts
# then open http://localhost:8080
```

## Hand it in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` copies `game/` and `screenshots/` to the output directory and writes
`dossier.json` with the vendored make.fun library.

## License

MIT — see [LICENSE](LICENSE).
