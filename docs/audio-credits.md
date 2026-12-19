# Audio credits and licences

Every body in the scene has a faint "radio" bed under the synthesized ship layer. Files under
`public/audio/` are trimmed to 16 s (pulsar: 22 real rotations), band-limited to 300 Hz–4 kHz, given
light radio crackle, loudness-normalized to about -24 LUFS, and encoded as Opus/OGG (40 kbps, mono)
with an AAC/M4A fallback (48 kbps, mono; used only when the browser cannot play Ogg Opus). Each file
is under 300 KB. Originals stay outside the repo in `E:\Proyectos\_scratch\audio-src\`.

The ship layer (hull hum, FTL spool, cruise drone, release, UI ticks, radio crackle) is synthesized
in `src/space/audio/synth.ts`; it uses no samples.

## Recordings

| Body      | Recording                                                                       | Credit                                                                          | Source                                                                                                                                                                                                                                           | Licence                                                                              |
| --------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| `sol`     | Sun Sonification (SOHO/MDI doppler data)                                        | NASA's Goddard Space Flight Center / Scientific Visualization Studio            | https://www.nasa.gov/wp-content/uploads/2018/07/sun_sonification.wav · page https://science.nasa.gov/svs/sounds-of-the-sun/                                                                                                                      | Public domain (NASA media; https://www.nasa.gov/nasa-brand-center/images-and-media/) |
| `tierra`  | Earth Chorus (Injun 3 spacecraft, University of Iowa)                           | NASA and The University of Iowa, Radio and Plasma Wave Group                    | https://space-audio.org/sounds/EarthChorus/earchor.mp3 · page https://space-audio.org/sounds/EarthChorus/EarthChorus.html                                                                                                                        | CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)                             |
| `marte`   | Synthesized plasma-wave bed (no clearly licensed MAVEN LPW recording was found) | Procedural synthesis for this site                                              | —                                                                                                                                                                                                                                                | Original synthesis, no third-party audio                                             |
| `jupiter` | Jupiter Chorus (Voyager 1 PWS, 5 March 1979 flyby)                              | NASA and The University of Iowa, Radio and Plasma Wave Group                    | https://space-audio.org/sounds/JupiterChorus/jov-chor.mp3 · page https://space-audio.org/sounds/JupiterChorus/JovianChorus.html                                                                                                                  | CC BY 4.0                                                                            |
| `saturno` | The Eerie Sounds of Saturn's Radio Emissions (Cassini RPWS, 24 March 2003)      | NASA/JPL and The University of Iowa, Radio and Plasma Wave Group (Cassini RPWS) | https://space-audio.org/cassini/SKR1/SKR-03-324.wav · page https://space-audio.org/cassini/SKR1/                                                                                                                                                 | CC BY 4.0                                                                            |
| `neptuno` | Voyager 2 Neptune Encounter, PWS wideband (7 August 1989, SCLK 4/10870.28)      | NASA and The University of Iowa, Radio and Plasma Wave Group (Voyager PWS)      | https://space.physics.uiowa.edu/plasma-wave/voyager/data/VGPW_2001/EXTRAS/AUDIO/P4/V2P4_009/C1087028_AUDIO.MP3 · page https://space.physics.uiowa.edu/plasma-wave/voyager/data/VGPW_2001/EXTRAS/HTML/NEPTUNE_ENCOUNTER/V2P4_009/V2P4_1087028.HTM | CC BY 4.0 (University of Iowa Space Audio)                                           |
| `salto`   | Voyager-1 Heliospheric Radio Emissions (Voyager PWS, 2–3 kHz)                   | NASA and The University of Iowa, Radio and Plasma Wave Group                    | https://space-audio.org/vger8204-darker-3.wav · page https://space-audio.org/vgr-helio.html                                                                                                                                                      | CC BY 4.0                                                                            |

University of Iowa Space Audio licence and preferred citation
(https://space-audio.org/citation.html): "The audio files found at this site are available under a
Creative Commons Attribution 4.0 International License." Preferred citation: "Original space audio
recordings provided courtesy of NASA and The University of Iowa. https://space-audio.org/" Files were
adapted (trimmed, band-limited, crackle added, loudness-normalized, re-encoded) for this site.

## Synthesized beds

- `luna` — synthesized. No clearly licensed lunar plasma-wave recording was found; generated as a
  faint solar-wind/lunar-wake hiss with sparse electrostatic dust ticks.
- `marte` — synthesized. No clearly licensed MAVEN LPW recording was found; generated as patchy
  ionospheric plasma noise with descending whistler-like chirps and a faint cyclotron ripple.
- `pulsar` — synthesized from the real rotation period of PSR B0329+54 (0.71452 s, 22 rotations per
  loop): sharp broadband pulse, weaker interpulse, steady radio hiss. It is not a recording.

Seamless looping: 16 s loop with a 1.5 s equal-power crossfade of the tail into the head
(pulsar: exact integer number of rotations). All beds are normalized with FFmpeg `loudnorm`.
