# Neon Arcade Hub

An interactive, extensible **3D Virtual Neon Arcade Shop** built with **Vite**, **TypeScript (strict mode)**, **Three.js**, **WebAudio API**, and **Vitest** — with **zero external 3D, image, or audio assets**.

Walk around a procedural neon arcade hall, inspect glowing CRT cabinets playing animated attract-mode previews, and launch browser games straight inside a zero-overhead `<iframe>` cartridge bay.

## Registered Cabinets

| Cabinet | Genre | Live URL |
| --- | --- | --- |
| **Pulse Grid** | Neon Arena Roguelite | `https://citycheah.github.io/arena-game/` |
| **GRIDLOCK** | Tactical Grid Strategy | `https://citycheah.github.io/tactical-game/` |
| **Orbital Ricochet** | Arcade Physics Action | `https://citycheah.github.io/arcade-game/` |
| **Neon Bastion** | Sci-Fi Tower Defense | `https://citycheah.github.io/tower-defense-game/` |
| **Neon Drift: Overdrive** | Synthwave Drift Action | `https://citycheah.github.io/drift-game/` |

Two decorative mystery cabinets (`NEXT DROP` and `OUT OF ORDER`) sit draped along the side walls so the hall feels alive and ready to expand.

## How to Add a New Game Cabinet (5 Lines)

Append one object to `REGISTERED_GAMES` in `src/registry/games.ts` — the room layout, 3D cabinet mesh, animated CRT attract screen, Quick-Launch directory card, and `localStorage` stats all auto-generate and auto-scale from 3 to 12+ cabinets:

```ts
{
  id: 'hyper-drift',
  title: 'Hyper Drift',
  url: 'https://citycheah.github.io/hyper-drift/',
  theme: { primary: '#38bdf8', secondary: '#fb7185' },
}
```

Optional fields (`subtitle`, `marqueeLabel`, `genre`, `description`, `controls`, `attractPattern`) can be added anytime for richer cards and marquee signage.

## Controls

| Input | Action |
| --- | --- |
| `WASD` / `Arrow Keys` | Walk across the arcade floor (no pointer lock required) |
| `Q` / `E` or Click-and-Drag | Look / turn camera |
| Click a 3D Cabinet | Smoothly walk right up in front of it |
| `Enter` / `Space` (near cabinet) | Insert coin and launch the cabinet |
| `Tab` | Open / close Quick-Launch Arcade Directory |
| `M` | Mute / unmute procedural Synthwave FM jukebox & SFX (or click the corner jukebox) |
| `← Step Back to Arcade` | Unmount iframe cleanly, save play time, and zoom back out |

> While inside a game cabinet, `Esc` is never hijacked by the hub so each game's internal pause menu works natively.

## Architecture Highlights

- **Single-Source Registry (`src/registry/games.ts`):** Pure data array defining playable cabinets and mystery placeholders.
- **Auto-Scaling Room Layout (`src/arcade/layout.ts`):** Pure `computeRoomLayout()` math distributes cabinets cleanly around a U-shaped hall, guarantees zero AABB overlap with the corner jukebox, and exposes collision clamping + proximity lookup.
- **Zero-Overhead Cartridge Lifecycle (`src/arcade/state.ts`, `src/main.ts`):** `EXPLORING -> ZOOMING_IN -> PLAYING -> ZOOMING_OUT -> EXPLORING`. While `PLAYING`, the Three.js `requestAnimationFrame` loop is cancelled and room ambience is paused for 0% background GPU/audio usage. Exiting navigates the iframe to `about:blank`, removes it from the DOM, persists elapsed play time to `localStorage`, and resumes the 3D scene seamlessly.
- **Procedural 3D & WebAudio (`src/scene/`, `src/audio/`):** Extruded cabinet silhouettes, curved CRT meshes, throttled ~22 FPS `CanvasTexture` attract loops, geometric neon carpet, acoustic wall panels, floating bokeh dust motes, corner Wurlitzer jukebox, and WebAudio synthwave ambience/SFX. No shadow maps or heavy post-FX passes.

## Local Development

```bash
npm install
npm run dev        # Start local Vite dev server
npm test           # Run Vitest unit tests
npx tsc --noEmit   # Strict TypeScript typecheck
npm run build      # Typecheck and build ./dist (base: "./")
npm run preview    # Preview production bundle locally
```
