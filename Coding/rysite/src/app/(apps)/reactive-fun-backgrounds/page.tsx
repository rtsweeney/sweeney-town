'use client';

import { useEffect, useRef, useState } from 'react';
import Breadcrumb from '@/components/Breadcrumb';
import Footer from '@/components/Footer';

// Party mode is a plain static page (no build step) so it can also be opened
// on its own, full screen, on the laptop that feeds the TV.
const PARTY_URL = '/visuals/reactive-fun-backgrounds/party.html';

// Same order and ids as public/visuals/reactive-fun-backgrounds/scenes/index.js
const scenes = [
  { id: 'rings', name: 'Bass rings', text: 'The spectrum wrapped around a circle. Every beat launches a ring outward at a speed set by the tempo.' },
  { id: 'skyline', name: 'Town EQ', text: 'A skyline where each building is an equalizer bar and the lit floors work like a VU meter.' },
  { id: 'lasers', name: 'Laser show', text: 'Five emitters sweep with the beat over a bouncing crowd, changing pattern every 16 beats.' },
  { id: 'airflow', name: 'Airflow', text: 'Air flowing past six pleated filters of different sizes, some spinning so the streams curve. Bass sets the wind speed, treble the turbulence.' },
  { id: 'ridgeline', name: 'Ridgeline', text: 'A pulsar-plot spectrogram: the last second of music drawn as a mountain range.' },
  { id: 'warp', name: 'Warp', text: 'A 3D starfield flown at the speed of the music, kicking forward on every beat.' },
  { id: 'fireworks', name: 'Fireworks', text: 'Each beat launches a shell. Heavy bass launches two, and treble makes the sparks glitter.' },
  { id: 'tunnel', name: 'Tunnel', text: 'Polygon rings rushing toward you, turning with the beat and changing shape every 32 beats.' },
  { id: 'aquarium', name: 'Jellyfish aquarium', text: 'The pixel aquarium. Jellies pulse at the tempo and swell on the beat; fish scatter when a shark drops by.' },
  { id: 'disco', name: 'Disco', text: 'A mirror ball turning in time over a light-up dance floor that changes pattern every 8 beats.' },
  { id: 'bounce', name: 'Bounce', text: 'Balls bouncing on an equalizer. A kick drum launches the ones on the left; hi-hats juggle the ones on the right.' },
  { id: 'kaleido', name: 'Kaleidoscope', text: 'One slice of shapes mirrored twelve ways. Each shape is a band, and the whole thing turns and zooms with the beat.' },
  { id: 'lava', name: 'Lava lamp', text: 'Wax blobs that melt together and pull apart. The bass is the heater; treble fizzes bubbles up the glass.' },
];

type PartyWindow = Window & { partyMode?: { goTo: (i: number) => void } };

const panel = { padding: '1.5rem', background: 'var(--glass-bg)', borderRadius: '12px', border: '1px solid var(--border)', marginBottom: '2rem' } as const;

export default function ReactiveFunBackgroundsPage() {
  const frame = useRef<HTMLIFrameElement>(null);
  const [scene, setScene] = useState<string | null>(null);
  const [src, setSrc] = useState(PARTY_URL);

  // Old links (the jellyfish page) arrive as ?scene=aquarium.
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get('scene');
    if (wanted && scenes.some((s) => s.id === wanted)) {
      setScene(wanted);
      setSrc(`${PARTY_URL}?scene=${wanted}`);
    }
  }, []);

  function pick(id: string) {
    setScene(id);
    // Switch the running player in place, so the mic keeps going. If it
    // hasn't loaded yet, open it on that scene instead.
    const win = frame.current?.contentWindow as PartyWindow | null | undefined;
    const i = scenes.findIndex((s) => s.id === id);
    try {
      if (win?.partyMode) { win.partyMode.goTo(i); return; }
    } catch { /* not reachable yet */ }
    setSrc(`${PARTY_URL}?scene=${id}`);
  }

  const fullUrl = scene ? `${PARTY_URL}?scene=${scene}` : PARTY_URL;

  return (
    <main>
      <div className="page-bg" />

      <div className="container">
        <div className="page-header">
          <Breadcrumb current="Reactive Fun Backgrounds" />
          <h1 className="section-title">
            <span className="gradient-text">Reactive Fun Backgrounds</span>
          </h1>
          <p className="section-subtitle" style={{ marginBottom: 0 }}>Something to put on the TV at a party. It listens to the room and moves to the music.</p>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '1rem' }}>
          <a href={fullUrl} target="_blank" rel="noopener" className="btn btn-primary">Open full screen for the TV &rarr;</a>
          <span style={{ color: 'var(--text-secondary)', fontSize: '0.92rem' }}>
            Click <strong>Start with the microphone</strong> in the player, or try the demo beat.
          </span>
        </div>

        <div style={{ position: 'relative', width: '100%', paddingBottom: '56.25%', marginBottom: '2rem', borderRadius: '12px', overflow: 'hidden', border: '1px solid var(--border)', background: '#070908' }}>
          <iframe
            ref={frame}
            src={src}
            style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', border: 'none' }}
            title="Party mode"
            allow="microphone; fullscreen; autoplay; screen-wake-lock"
            allowFullScreen
            sandbox="allow-scripts allow-same-origin allow-popups"
          />
        </div>

        <h2 style={{ fontSize: '1.3rem', fontWeight: 700, marginBottom: '0.5rem' }}>Scenes</h2>
        <p style={{ color: 'var(--text-secondary)', marginBottom: '1rem' }}>
          Pick one to switch the player, or leave auto-cycle on and it changes scene on a beat every 75 seconds.
        </p>
        <div className="projects-grid" style={{ marginBottom: '2rem' }}>
          {scenes.map((s, i) => (
            <button
              key={s.id}
              type="button"
              onClick={() => pick(s.id)}
              aria-pressed={scene === s.id}
              className={`card ${s.id === 'aquarium' ? 'card-accent-teal' : 'card-accent-purple'}`}
              style={{ textAlign: 'left', cursor: 'pointer', font: 'inherit', padding: '1.25rem 1.5rem', color: 'inherit', outline: scene === s.id ? '2px solid var(--accent-primary)' : undefined }}
            >
              <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '0.4rem' }}>
                <span style={{ color: 'var(--text-muted)', fontWeight: 500, marginRight: '0.5rem' }}>{i + 1}</span>
                {s.name}
              </h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem', lineHeight: 1.6 }}>{s.text}</p>
            </button>
          ))}
        </div>

        <div style={panel}>
          <h2 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '1rem' }}>Setting it up for a party</h2>
          <ol style={{ color: 'var(--text-secondary)', lineHeight: 1.8, marginLeft: '1.5rem' }}>
            <li>Open it full screen on the laptop that feeds the TV (cast the tab, or plug in HDMI) and start the microphone.</li>
            <li>Move the mouse to bring up the controls. The strip at the top shows what the mic hears: the bars should jump with the music and the dot should flash on the kick. If they barely move, pick another input from the list. A USB or webcam mic near the speakers beats a laptop mic across the room.</li>
            <li>If the picture lands after the music (usual when casting), slide <strong>Sync</strong> toward &ldquo;visuals earlier&rdquo; until rings leave the centre right on the thump.</li>
            <li>Leave it. The controls and cursor fade away, it changes scene on its own, and it drifts gently when the room goes quiet.</li>
          </ol>
        </div>

        <div style={panel}>
          <h2 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '1rem' }}>How it works</h2>
          <ul style={{ color: 'var(--text-secondary)', lineHeight: 1.8, marginLeft: '1.5rem' }}>
            <li><strong>Hearing the room</strong>: an FFT splits the mic signal into 24 bands spaced like a musical scale, from 40 Hz to 14 kHz.</li>
            <li><strong>Ignoring the room</strong>: each band learns its own noise floor (hum, fans, chatter) and shows only how far the sound rises above it, so background noise reads as nothing and music fills the screen.</li>
            <li><strong>Beats and tempo</strong>: a beat is a sudden rise in the low and mid bands. The rhythm of those rises over the last 8 seconds gives the tempo, and a beat grid locked to it predicts the next beat.</li>
            <li><strong>Smooth motion</strong>: beats ease in over a few frames, and anything that sweeps with the music follows a steady beat clock that is steered toward the grid, never snapped to it.</li>
            <li><strong>Sync slider</strong>: casting makes the TV picture late. Slide toward &ldquo;earlier&rdquo; and beat hits fire ahead of time on the predicted grid; slide toward &ldquo;later&rdquo; if your speakers lag instead (Bluetooth).</li>
            <li><strong>Private</strong>: sound is analysed in the browser and never recorded or sent anywhere.</li>
          </ul>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem', marginTop: '1rem' }}>
            Keys: arrows switch scenes, 1 to 9 and 0 jump to the first ten, Space toggles auto-cycle, F is full screen, C changes colours, [ and ] nudge the sync.
          </p>
        </div>
      </div>

      <Footer />
    </main>
  );
}
