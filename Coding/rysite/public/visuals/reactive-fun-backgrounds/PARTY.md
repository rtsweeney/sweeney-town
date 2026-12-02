# Party mode

Sound-reactive, full-screen visuals for the TV at a party. Open
`party.html`, click once to start, and leave it running. Plain ES modules,
no build step, no dependencies.

On the site it lives at `/projects/reactive-fun-backgrounds/party-mode`
(embedded) and `/visuals/reactive-fun-backgrounds/party.html` (full screen,
which is what you want on a TV).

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
| `js/party-app.js` | Glue: settings, keys, scene switching, idle mode, wake lock, the bar's show/fade |
| `js/audio-engine.js` | Turns sound into numbers: 24 bands, bass/mid/treble, beats, tempo, phase, and the sync delay |
| `js/demo-beat.js` | A 124 BPM house loop made with Web Audio, so you can try it without a mic |
| `scenes/kit.js` | Shared helpers: palettes, colour maths, noise, random |
| `scenes/*.js` | The eight scenes; `scenes/index.js` lists them in order |

## The scenes

1. **Bass rings**: the spectrum wrapped around a circle, mirrored left/right. The core swells with bass and each beat launches a ring outward at a speed set by the tempo.
2. **Town EQ**: a skyline where each building is an EQ bar. Windows light floor by floor like a VU meter, red roof lights hold the peaks, and two searchlights swing on the beat.
3. **Laser show**: five emitters, seven beams each, aimed by the beat phase. The pattern changes every 16 beats; the crowd bounces and throws hands up on hits.
4. **Airflow**: textbook potential flow around a cylinder, drawn as a pleated air filter cartridge. Bass is wind speed, treble is turbulence, colour is local speed.
5. **Ridgeline**: the pulsar-plot look. Every 1/30 s a new spectrum row is pushed in at the bottom and the old ones march up, so you see the last second of music as mountains.
6. **Warp**: a 3D starfield. Each star belongs to a band, loudness sets speed, beats kick it forward, treble spins it.
7. **Fireworks**: each beat launches a shell, heavy bass launches two. Sparks fall under gravity and glitter with the treble.
8. **Tunnel**: polygon rings rushing toward you (radius = R / depth). Each beat twists it an eighth of a turn and shifts colour; the shape changes every 32 beats.

## How the sound becomes pictures

1. **Hearing.** A Web Audio `AnalyserNode` runs an FFT 60 times a second. That gives 1024 frequency bins, about 21 Hz wide each.
2. **Bands.** Bins are grouped into 24 bands spaced evenly on a log scale from 40 Hz to 14 kHz, because ears hear pitch that way: an octave is an octave whether it's 50 to 100 Hz or 5 to 10 kHz. Bands 0 to 4 average into `bass`, 5 to 14 into `mid`, 15 to 23 into `treble`.
3. **Auto-gain.** Every band is divided by the loudest sound heard recently. That peak slowly decays (about 26% per second), so if the room gets quieter the picture catches up within a few seconds. A quiet kitchen and a loud living room both fill the screen.
4. **Beats.** "Spectral flux" is how much the bass bands *rose* since the last frame (falls are ignored). A kick drum makes a big jump. A beat fires when the flux is more than 1.6 standard deviations above its own recent average and at least 220 ms have passed since the last beat.
5. **Tempo.** The time gaps between recent beats (and between every pair a few beats apart) are converted to BPM, folded into 80 to 170 BPM (so 60 becomes 120), and voted into a histogram. The winning bar is the tempo, and its share of the votes is the *confidence*.
6. **Beat grid.** Knowing the tempo and when the last beat landed, the engine keeps a grid of where future beats should land, nudging it a quarter of the way toward each real beat so it stays locked. `phase` (0 to 1) says where you are between beats; the lasers and searchlights sweep on it.
7. **Quiet rooms.** If nothing louder than a whisper is heard for 3 seconds, the app blends in a slow synthetic 72 BPM "breathing" signal, so the TV drifts gently instead of freezing.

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
| 1 to 8 | Jump to a scene |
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
jumps to 1 on each beat and decays, `f.u` is a size unit so things scale
from a phone to a 4K TV).

## Notes

- The mic is never connected to the speakers and nothing is recorded or
  sent anywhere; the analysis is just numbers in memory.
- The canvas is capped at about 2.4 million pixels, so a 4K TV renders at
  roughly 1080p resolution and stays smooth on a modest laptop.
- With "reduce motion" set in the OS, full-screen flashes are toned down.
- A Wake Lock keeps the screen from sleeping while it runs.
