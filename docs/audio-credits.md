# Audio credits and licences

Every sound on this site is original synthesis written for this repository. No samples and no
third-party recordings are used, played or shipped; the only audio assets in the repository are
offline renders of this project's own synth (`public/audio/`, described below).

## Live sound (`src/space/audio/`)

The live engine (`engine.ts`) creates one `AudioContext` on the first user gesture, applies the
user's sound settings and visibility gating, and generates everything with the Web Audio API:

- **Ship layer** (`synth-ship.ts`): a soft warm room hum (`startHum`), a gentle air-whoosh plus
  sine-fifth shimmer for FTL spool (`scheduleSpool`), a calm breathing drone for cruise
  (`startCruise`), a quiet blooming fifth with an air tail on arrival (`scheduleRelease`), and
  rounded sine chimes for UI ticks (`scheduleTick`).
- **Per-body beds** (`synth-radio.ts` + `pad-tuning.ts`): a calm harmonic pad per body, seeded
  from `seeds.ts`. Each seed picks a warm root, a consonant ambient chord colour, partial levels,
  slow lowpass drift, slow amplitude breathing and a whisper of lowpassed air noise. The seed
  tuning is deterministic, shared with the offline renderer, and layered through a lowpass with
  an equal-power crossfade when the body changes.

There is no crackle, radio band-limiting, static or sample playback in the live path.

## Static beds (`public/audio/`)

`public/audio/<body>.ogg` and `.m4a` are 16-second seamless mono loops of the same synthesized
pads, rendered offline by `tools/render-audio-beds.ts` from the same seeded tuning. They are
encoded as Opus/OGG (40 kbps, mono) with an AAC/M4A fallback (48 kbps, mono) and normalized to a
gentle bed level (mean volume about -24 dBFS, peaks around -15 dBFS). Each file is under 300 KB.
The live engine synthesizes the same beds directly and does not fetch these files.

## Licence

All audio here is original procedural synthesis created for this site; no attribution is
required and no third-party licences apply. The offline rendering script (`tools/render-audio-beds.ts`)
and the in-browser synth (`scripts/render-audio.ts` helpers) use only the project's own code.
