# Party mode

Sound-reactive, full-screen visuals for the TV at a party. Open
`party.html`, click once to start, and leave it running. Plain ES modules,
no build step, no dependencies.

On the site it lives at `/reactive-fun-backgrounds` (embedded, with a scene
picker) and `/visuals/reactive-fun-backgrounds/party.html` (full screen,
which is what you want on a TV). The old jellyfish aquarium page is now a
scene here; its old addresses redirect to it.

## Drop it into any page

`party.html` is self-contained (start screen, control bar, styles), so one
line embeds it anywhere:

```html
<iframe src="/visuals/reactive-fun-backgrounds/party.html"
        allow="microphone; fullscreen; autoplay; screen-wake-lock"
        style="width:100%;aspect-ratio:16/9;border:0"></iframe>
```

The `allow` list matters: without `microphone` the browser won't offer the
mic inside the frame. For a TV, open `party.html` directly instead.

## Files

| File | What it does |
| --- | --- |
| `party.html`, `css/party.css` | Start screen, canvas, and the control bar |
| `js/party-app.js` | Glue: settings, keys, scene switching, idle mode, wake lock, the bar's show/fade, the sound meter and input picker, and the smoothing between sound and picture |
| `js/audio-engine.js` | Turns sound into numbers: 24 bands, bass/mid/treble, beats, tempo, phase, and the sync delay |
| `js/demo-beat.js` | A 124 BPM house loop made with Web Audio, so you can try it without a mic |
| `scenes/kit.js` | Shared helpers: palettes, colour maths, noise, random |
| `scenes/*.js` | The thirteen scenes; `scenes/index.js` lists them in order |
| `jellyfish.html`, `index.html` | Redirects from the old pages to `party.html` |

## The scenes

1. **Bass rings**: the spectrum wrapped around a circle, mirrored left/right. The core swells with bass and each beat launches a ring outward at a speed set by the tempo.
2. **Town EQ**: a skyline where each building is an EQ bar. Windows light floor by floor like a VU meter, red roof lights hold the peaks, and two searchlights swing on the beat.
3. **Laser show**: five emitters, seven beams each, aimed by the beat phase. The pattern changes every 16 beats; the crowd bounces and throws hands up on hits.
4. **Airflow**: textbook potential flow around six cylinders of different sizes, drawn as pleated air filter cartridges. Each adds a doublet to the wind; three of them spin, which adds a vortex (circulation) so the streams bend up or down past them, the Magnus effect. They push each other apart so they never overlap, the big one follows the mouse, and each swells with its own part of the music (big ones with bass, small ones with treble). Bass is wind speed, treble is turbulence, colour is local speed.
5. **Ridgeline**: the pulsar-plot look. Every 1/30 s a new spectrum row is pushed in at the bottom and the old ones march up, so you see the last second of music as mountains.
6. **Warp**: a 3D starfield. Each star belongs to a band, loudness sets speed, beats kick it forward, treble spins it.
7. **Fireworks**: each beat launches a shell, heavy bass launches two. Sparks fall under gravity and glitter with the treble.
8. **Tunnel**: polygon rings rushing toward you (radius = R / depth). It turns an eighth of a turn per beat and shifts colour on each one; the shape changes every 32 beats.
9. **Jellyfish aquarium**: the pixel aquarium that used to be its own page. Each jelly's pulse eases toward the tempo and swells on the beat, bass lifts them, fish swim faster to faster music, and a shark visits every minute or two. Its creatures were written to move a fixed amount per frame, so the scene steps them on a fixed 60 Hz clock and they keep the right speed on any screen.
10. **Disco**: a mirror ball over a light-up dance floor in perspective. The ball turns a quarter turn every 8 beats on the beat clock, so the specks it throws on the walls glide in time and sparkle with the treble. Two spotlights sweep the floor. The floor changes pattern every 8 beats: spectrum, a checkerboard that flips each beat, a ripple from the middle, and a chase.
11. **Bounce**: balls of different sizes on an equalizer floor, bass on the left. A rising column hands its speed to any ball on it (capped so nothing flies off the top), so kicks launch the left side and hi-hats juggle the right. Gravity, wall bounces, ball-on-ball collisions weighted by size, and a squash on landing.
12. **Kaleidoscope**: one wedge of circles, diamonds and bars, one per band from bass in the middle to treble at the rim, drawn twelve times (six turns, each mirrored). Shapes swing across the wedge on the beat clock, the pattern turns a little each beat and zooms on hits, and the colours rotate every 8 beats.
13. **Lava lamp**: metaballs. Each blob's field is r² / d², the fields add up, and wherever the total passes 1 it's wax, so blobs merge and split on their own. It's computed on a 160-pixel-wide grid and scaled up, which softens the edges like the glass does. The bass is the heater (how fast the blobs rise and sink), beats swell them, and treble sends bubbles up.

## How the sound becomes pictures

1. **Hearing.** A Web Audio `AnalyserNode` runs an FFT every frame: 1024 frequency bins about 21 Hz wide, read as decibels (`getFloatFrequencyData`).
2. **Bands.** Bins are grouped into 24 bands spaced evenly on a log scale from 40 Hz to 14 kHz, because ears hear pitch that way: an octave is an octave whether it's 50 to 100 Hz or 5 to 10 kHz. The power in each band is added up and turned back into dB.
3. **The room's noise floor.** Every band learns how quiet it gets: its floor drops quickly to any new low (12 dB a second) and creeps up slowly (0.4 dB a second), so it settles on the quietest few percent of moments, which is the hum, fans and chatter. For the first 4 seconds after the mic starts it rises faster, so it finds the room quickly. A band then counts as sound only once it's a few dB above its floor; bands made of only one or two FFT bins wobble more, so they need a bigger margin (3 + 7/sqrt(bins) dB).
4. **Levels.** What each band shows (0 to 1) is how far it is above its floor, compared to the loudest it's been recently (at least 18 dB of range). So room noise reads as about 0 and music fills the screen, in a quiet kitchen or a loud living room. Values rise in 25 ms and fall over 180 ms, like a VU meter. `bass` averages bands 0 to 8 (up to about 250 Hz, because small mics and TV speakers barely reproduce the lowest octave), `mid` 9 to 15, `treble` 16 to 23.
5. **Onsets.** Onset strength is how many dB the bass and low-mid bands rose over the last 35 ms, counting only bands clearly above their floor, and weighting each rise by how loud the band ends up (a quiet note rising out of silence counts less than a kick). An onset fires when that is 1.5 standard deviations above its average over the last second, and at least 220 ms after the last one.
6. **Tempo.** Onset strength is kept for 8 seconds at 100 samples a second. Its autocorrelation (how well it lines up with itself shifted by a lag) is checked for every lag from 80 to 170 BPM, with a gentle preference for tempos near 120. The best lag is the tempo; how far it stands above the rest is the *confidence*.
7. **Beat grid.** A comb (8 beats at that tempo) is slid along the recent onsets to find where the beats fall, and real onsets keep nudging it. Once the engine is fairly sure of the tempo, beats come from the grid, so they land evenly on the beat and skip off-beat bass notes, hats and claps; beats it coasts through without hearing them (a breakdown) are softer. `phase` (0 to 1) says where you are between beats.
8. **Quiet rooms.** If the loudest band stays within a few dB of the room for 3 seconds, the app blends in a slow synthetic 72 BPM "breathing" signal, so the TV drifts gently instead of freezing.

### What was wrong with the microphone (December 2026)

The first version divided every band by the loudest sound heard recently.
The analyser's numbers are decibels mapped onto 0 to 255, and a room's
noise never maps to 0, so in a quiet moment that auto-gain stretched the
room's own hum up to fill the screen, and when music came in it got squeezed
back down. On a simulated laptop mic across a room, ambient noise and music
came out at the same level (0.35 against 0.34). Beat detection also leaned
on the lowest bands, which laptop and phone mics hardly hear.

Measuring against each band's noise floor (steps 3 and 4) fixed both: the
same simulation now gives 0.06 for the room and 0.48 for the music, and the
engine catches all 41 kicks in a 20 second clip with no false beats, at 124
BPM, for a laptop mic, a phone across the room, and a party where people
talk over the music.

One case it still gets wrong: a clean line-in of a track whose off-beat
bass is as punchy as its kick. The grid then locks onto the bass notes, half
a beat off. It stays steady and musical, just on the "and" instead of the
beat.

### Smooth motion

Raw analysis is jumpy by nature: beats are instants and tempo estimates get
revised. The app smooths it before scenes see it:

- **`f.beatPos`** is a beat clock that only runs forward: it advances at the
  tempo and is gently steered toward the grid, never snapped. Scenes used to
  compute `beats + phase` themselves, which jumped by up to a whole beat when
  a beat fired a little before the grid said it would. Lasers, searchlights
  and the tunnel's twist now glide.
- **`f.pulse`** rises over about 40 ms instead of in one frame, and its height
  follows how sure the engine is of the beat.
- The tempo shown to scenes eases toward a new estimate.
- Trails (`wash`) and other per-frame effects are scaled by the real frame
  time, so they look the same at 30, 60 or 120 Hz. Ridgeline's ridges glide
  back between new rows instead of stepping 30 times a second, and the
  Airflow filter eases toward the mouse instead of jumping to it.
- Nothing is allocated per frame (analysis history, blend buffers and the
  feature object are reused), so the garbage collector doesn't cause hitches.

## Sound check and input picker

The control bar's top row shows what the app hears, live: the 24 bands as
scenes get them, a strip for onset strength against the beat threshold, a dot
that flashes on each beat, and text with the input level, how many dB the
loudest band is above the room, and the tempo with how sure it is. If the
bars only twitch while music plays, the mic isn't hearing it well: pick
another input from the list (remembered in the browser), or move the mic
closer to the speakers. Some laptops apply their own voice processing
(Windows "Voice clarity", macOS "Voice isolation"), which removes music as
"noise"; turn that off for the mic if the meter stays flat.

## The sync slider (TV lag)

Move the mouse and a bar slides up from the bottom; it fades away again
after a few seconds of no input. The slider runs from -500 ms ("visuals
earlier") to +500 ms ("visuals later"). `[` and `]` nudge it by 10 ms. It's
remembered in the browser.

There are two different kinds of lag and they need opposite fixes:

- **Picture behind the music (slide toward "earlier", negative).** The
  usual case: the laptop hears the room with its mic, but casting adds
  100 to 300 ms before the TV shows the frame. We can't see the future, so we
  use the beat grid: if the tempo is steady, beats are fired *that many ms
  before* the grid says they'll land. The tradeoff: only the beat hits
  (rings, fireworks, flashes, twists) lead. The smooth levels (bar heights,
  speed) still trail by the cast delay, because they can't be predicted.
  And when there's no steady tempo (talking, a slow song), beats fall back
  to live.
- **Music behind the picture (slide toward "later", positive).** Happens
  when the sound comes from this device through Bluetooth speakers (the
  demo beat or a music file), since Bluetooth adds 150 to 250 ms. Here we
  simply wait: every frame of analysis is kept for 2 seconds and the scene
  is handed the one from that many ms ago. Everything lines up exactly,
  levels included.

To set it: put on something with a clear kick, watch Bass rings, and slide
until rings leave the centre right on the thump.

## Controls

| Key | Does |
| --- | --- |
| ← → / PageUp PageDown / N | Previous / next scene (presentation clickers work) |
| 1 to 9, 0 | Jump to scene 1 to 10 (arrows reach the rest) |
| Space / Enter | Auto-cycle on or off (a new scene every 75 s, switched on a beat) |
| F | Full screen |
| C | Next colour palette (Town, Neon, Ice) |
| [ ] | Sync 10 ms earlier / later |
| M | Back to the microphone |

URL parameters override saved settings, handy for a bookmark on the party
laptop: `party.html?scene=lasers&auto=1&colours=neon&sync=-180`.

## Adding a scene

Make `scenes/my-scene.js`:

```js
import { wash, rgba } from './kit.js';

export default {
  id: 'my-scene',
  name: 'My scene',
  how: 'One or two sentences on how it reacts, shown in the control bar.',
  create(g) {            // g is the canvas 2D context
    return {
      resize(w, h) {},   // CSS pixels; the canvas is already scaled for retina
      frame(f) {
        wash(g, f, 0.25); // translucent clear = motion trails
        g.fillStyle = rgba(f.pal[0], 0.8);
        const r = f.u * (80 + 300 * f.a.bass + 120 * f.pulse);
        g.beginPath();
        g.arc(f.w / 2, f.h / 2, r, 0, Math.PI * 2);
        g.fill();
      },
    };
  },
};
```

Then add it to the list in `scenes/index.js`. Everything a frame gets is
documented at the top of `scenes/kit.js` (`f.a` is the audio, `f.pulse`
rises on each beat and decays, `f.beatPos` is a smooth beat clock for
anything that sweeps with the music, `f.u` is a size unit so things scale
from a phone to a 4K TV). Move things by `f.dt` (seconds), not per frame.

## Notes

- The mic is never connected to the speakers and nothing is recorded or
  sent anywhere; the analysis is just numbers in memory.
- The canvas is capped at about 2.4 million pixels, so a 4K TV renders at
  roughly 1080p resolution and stays smooth on a modest laptop.
- With "reduce motion" set in the OS, full-screen flashes are toned down.
- A Wake Lock keeps the screen from sleeping while it runs.
