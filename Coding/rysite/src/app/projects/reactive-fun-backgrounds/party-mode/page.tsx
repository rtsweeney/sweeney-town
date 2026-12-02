'use client';

import Link from 'next/link';
import Footer from '@/components/Footer';

const PARTY_URL = '/visuals/reactive-fun-backgrounds/party.html';

const scenes = [
  { name: 'Bass rings', text: 'The spectrum wrapped around a circle; every beat launches a ring at a speed set by the tempo.' },
  { name: 'Town EQ', text: 'A skyline where each building is an equalizer bar and the lit floors work like a VU meter.' },
  { name: 'Laser show', text: 'Five emitters sweep on the beat grid over a bouncing crowd, changing pattern every 16 beats.' },
  { name: 'Airflow', text: 'Potential flow past a pleated cartridge; the bass sets the wind speed, colour shows local velocity.' },
  { name: 'Ridgeline', text: 'A pulsar-plot spectrogram: the last second of music drawn as a mountain range.' },
  { name: 'Warp', text: 'A 3D starfield flown at the speed of the music, jumping on every beat.' },
  { name: 'Fireworks', text: 'Each beat launches a shell; heavy bass launches two, treble makes the sparks glitter.' },
  { name: 'Tunnel', text: 'Polygon rings rushing toward you, twisting an eighth of a turn on each beat.' },
];

const tags = ['Canvas API', 'Web Audio API', 'Beat & Tempo Tracking', 'Fullscreen API', 'Wake Lock'];

export default function PartyModePage() {
  return (
    <main>
      <div className="page-bg" />

      <div className="container">
        <div style={{ marginBottom: '1.5rem' }}>
          <Link href="/projects/reactive-fun-backgrounds" style={{ textDecoration: 'none', color: 'var(--accent-color)' }}>
            &larr; Back to Reactive Fun Backgrounds
          </Link>
        </div>

        <div className="page-header">
          <h1 className="section-title">
            <span className="gradient-text">Party Mode</span>
          </h1>
          <p className="section-subtitle" style={{ marginBottom: 0 }}>Sound-reactive visuals for the TV at your party</p>
        </div>

        <div style={{ marginBottom: '2rem', padding: '1rem', background: 'var(--card-bg)', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
          <p style={{ marginBottom: '1rem', color: 'var(--text-secondary)' }}>
            Eight scenes that listen to the room through your microphone and move to the music: bass, mids, treble, beats and tempo.
            Open it on a laptop, cast or plug into the TV, click once to start, and leave it running. It cycles scenes on its own and
            drifts gently when the room goes quiet.
          </p>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
            {tags.map((tag) => (
              <span key={tag} style={{ padding: '0.3rem 0.7rem', background: 'rgba(120, 115, 245, 0.1)', border: '1px solid var(--accent-color)', borderRadius: '6px', fontSize: '0.85rem', color: 'var(--accent-color)' }}>{tag}</span>
            ))}
          </div>
          <a href={PARTY_URL} target="_blank" rel="noopener" className="btn btn-primary">Open full screen for the TV &rarr;</a>
        </div>

        <div style={{ position: 'relative', width: '100%', paddingBottom: '56.25%', marginBottom: '2rem', borderRadius: '12px', overflow: 'hidden', border: '1px solid var(--border-color)' }}>
          <iframe
            src={PARTY_URL}
            style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', border: 'none' }}
            title="Party Mode"
            allow="microphone; fullscreen; autoplay; screen-wake-lock"
            allowFullScreen
            sandbox="allow-scripts allow-same-origin allow-popups"
          />
        </div>

        <div style={{ padding: '1.5rem', background: 'var(--card-bg)', borderRadius: '12px', border: '1px solid var(--border-color)', marginBottom: '2rem' }}>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '1rem' }}>Scenes</h3>
          <ul style={{ color: 'var(--text-secondary)', lineHeight: 1.8, marginLeft: '1.5rem' }}>
            {scenes.map((s) => (
              <li key={s.name}><strong>{s.name}</strong> — {s.text}</li>
            ))}
          </ul>
        </div>

        <div style={{ padding: '1.5rem', background: 'var(--card-bg)', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '1rem' }}>How it works</h3>
          <ul style={{ color: 'var(--text-secondary)', lineHeight: 1.8, marginLeft: '1.5rem' }}>
            <li><strong>Hearing the room</strong> — an FFT splits the mic signal into 24 bands spaced like an octave scale, from 40 Hz to 14 kHz.</li>
            <li><strong>Auto-gain</strong> — levels are divided by the loudest recent sound, so a quiet kitchen and a loud living room both fill the screen.</li>
            <li><strong>Beats and tempo</strong> — a beat is a sudden jump in bass energy; the gaps between beats vote on the BPM, and a beat grid predicts the next one.</li>
            <li><strong>Sync slider</strong> — casting makes the TV picture late. Slide toward &ldquo;earlier&rdquo; and beat hits fire ahead of time on the predicted grid. Slide toward &ldquo;later&rdquo; if your speakers lag instead (Bluetooth).</li>
            <li><strong>Hands-free</strong> — the cursor and controls hide after a few seconds; move the mouse to bring them back. Arrow keys switch scenes, Space toggles auto-cycle, F is fullscreen.</li>
            <li><strong>Private</strong> — sound is analysed in the browser and never recorded or sent anywhere.</li>
          </ul>
        </div>
      </div>

      <Footer />
    </main>
  );
}
