import type { Metadata } from 'next';
import Breadcrumb from '@/components/Breadcrumb';
import CadViewerLoader from '@/components/CadViewerLoader';
import CodeBlock from '@/components/CodeBlock';
import EinkScreen from '@/components/EinkScreen';
import Footer from '@/components/Footer';
import { UV_METER_COMMIT, UV_METER_REPO } from '@/lib/builds';
import {
  DEMO_CHANNELS,
  DEMO_CHART,
  DEMO_DOSE,
  DEMO_HISTORY,
  EINK_H,
  EINK_W,
  aviatorsScreen,
  channelsScreen,
  chargeScreen,
  chartScreen,
  summaryScreen,
} from '@/lib/eink';
import { UV_METER_CAD, UV_METER_GLB, UV_METER_STEP_ZIP } from '@/lib/uvMeterCad';
// The same file the download link serves (next.config.mjs imports .ino as text).
import firmware from '../../../../public/code/uv-index-meter/uv_meter_v1_1.ino';

export const metadata: Metadata = {
  title: 'Beach UV Index Meter — ESP32 + E-ink, with 3D CAD and Code | Sweeney Town',
  description:
    'An ESP32 Feather, a tri-color e-ink screen and an AS7331 UV sensor that estimate the UV index every 30 seconds, show it in a pair of aviators and track your sun dose. Spin the sealed enclosure in 3D, download its STEP, and read the full Arduino code.',
  openGraph: {
    title: 'Beach UV Index Meter — ESP32 + E-ink',
    description: 'A sun-dose tracker for the beach, with its 3D CAD and the full ESP32 Arduino sketch.',
    type: 'website',
  },
};

const FILE = 'uv_meter_v1_1.ino';
const DOWNLOAD = `/code/uv-index-meter/${FILE}`;

/** The model, with the firmware's three main screens on its e-paper: click its button to step through them. */
const CAD = {
  ...UV_METER_CAD,
  display: {
    material: 'int_eink_screen',
    width: EINK_W,
    height: EINK_H,
    inks: ['#ecebe4', '#22221f', '#b7322c'] as [string, string, string],
    press: 'int_button_16mm',
    screens: [
      { ...aviatorsScreen(6.8), label: 'the aviators, at a UV index of 6.8' },
      { ...channelsScreen(DEMO_CHANNELS), label: 'the UV channels against their records' },
      { ...chartScreen(DEMO_CHART, DEMO_DOSE), label: 'the chart of the afternoon and the sun dose' },
    ],
  },
};

const MORE_SCREENS = [
  {
    screen: channelsScreen(DEMO_CHANNELS),
    label: 'The channels screen: UVA 5500, UVB 184 and UVC 3 microwatts per square centimetre, each as a bar against its record',
    caption: 'Press: UVA, UVB and UVC, each against its all-time record. UVB, the band that burns, in red.',
  },
  {
    screen: chartScreen(DEMO_CHART, DEMO_DOSE),
    label: `The chart screen: three hours of UV index, peaking near 9 with a dip for a cloud, ${DEMO_DOSE.toFixed(1)} UVI-hours so far`,
    caption: 'Press again: the UV index since you turned it on (up to 6.5 h), the UVI-7 line, and your dose.',
  },
  {
    screen: summaryScreen(DEMO_HISTORY),
    label: `The session screen: ${DEMO_DOSE.toFixed(1)} UVI-hours today, with bars for the last five sessions`,
    caption: 'Hold the button: the session is saved, next to your last five.',
  },
  {
    screen: chargeScreen(),
    label: 'The low battery screen: a nearly empty battery and the words charge me',
    caption: 'Below 3.5 V it saves the session and asks for a charge.',
  },
];

const SCREENS = [
  { uvi: 2.4, caption: 'UV 2.4: clear lenses' },
  { uvi: 6.8, caption: 'UV 6.8: tinted from 3, with hearts' },
  { uvi: 9.6, caption: 'UV 9.6: red from 8, flames from 9' },
];

const adafruit = (id: number) => `https://www.adafruit.com/product/${id}`;

const PARTS: { name: string; href?: string; note: string }[] = [
  { name: 'Adafruit ESP32 Feather V2', href: adafruit(5400), note: 'the brains, asleep most of the time' },
  { name: '2.13" tri-color e-ink FeatherWing (SSD1680)', href: adafruit(4814), note: 'stacked on the Feather' },
  {
    name: 'SparkFun AS7331 spectral UV sensor',
    href: 'https://www.sparkfun.com/sparkfun-spectral-uv-sensor-as7331-qwiic.html',
    note: 'UVA, UVB and UVC, over Qwiic, under a quartz window',
  },
  { name: '2500 mAh LiPo', note: 'with a 3.5 V cutoff' },
  { name: 'IP67 push button', note: 'on GPIO 27, to wake it and change screens' },
];

export default function UvIndexMeterPage() {
  const lineCount = firmware.replace(/\n$/, '').split('\n').length;

  return (
    <main>
      <div className="page-bg" />

      <div className="container">
        <div className="page-header">
          <Breadcrumb root={{ label: 'CAD & hardware', href: '/cad' }} current="Beach UV Index Meter" />
          <h1 className="section-title">
            <span className="gradient-text">Beach UV Index Meter</span>
          </h1>
          <p className="section-subtitle" style={{ marginBottom: 0 }}>
            An ESP32, a tri-color e-ink screen and a UV sensor that estimate the UV index every 30 seconds,
            show it in a pair of aviators, and keep a running sun dose while you&apos;re on the sand.
          </p>
        </div>

        <section id="cad" className="uvm-cad" aria-labelledby="uvm-cad-title">
          <h2 id="uvm-cad-title" className="sr-only">The enclosure in 3D</h2>
          <CadViewerLoader model={CAD} />
          <div className="uvm-cad-foot">
            <ul className="cadv-legend" aria-label="Materials">
              {Object.entries(UV_METER_CAD.appearances).map(([key, a]) => (
                <li key={key}>
                  <span
                    className={`cadv-swatch${a.native ? ' cadv-swatch-native' : a.opacity < 1 ? ' cadv-swatch-clear' : a.metalness > 0.5 ? ' cadv-swatch-metal' : ''}`}
                    style={{ '--swatch': a.color } as React.CSSProperties}
                    aria-hidden="true"
                  />
                  <span>
                    <strong>{a.label}</strong>
                    {a.note}
                  </span>
                </li>
              ))}
            </ul>
            <div className="uvm-code-actions">
              <a href={UV_METER_STEP_ZIP} download className="btn btn-primary">Download STEP (.zip, 0.6 MB)</a>
              <a href={UV_METER_GLB} download className="btn btn-secondary">.glb with colors</a>
            </div>
          </div>
          <p className="uvm-note">
            A two-piece shell sealed by three lip gaskets, with a cradle that clamps the fused-quartz window
            the UV sensor looks through, and a plug for the USB port. Inside, the Feather and its e-ink
            FeatherWing hang from the lid, the AS7331 sits under the quartz, and the LiPo lies on the floor.
            Explode it to see each part, or click the button on top to change screens, just as a short press
            does.
          </p>
        </section>

        <section className="uvm-screens" aria-label="The meter's main screen at three UV levels">
          {SCREENS.map((s) => <EinkScreen key={s.uvi} uvi={s.uvi} caption={s.caption} />)}
        </section>
        <section className="uvm-more" aria-labelledby="uvm-more-title">
          <h2 id="uvm-more-title" className="home-h2">Every other screen</h2>
          <p className="uvm-more-lede">
            The same afternoon at the beach, three hours of it, ending at UV 6.8 as in the middle pair of aviators.
          </p>
          <div className="uvm-more-screens">
            {MORE_SCREENS.map((s) => (
              <EinkScreen key={s.caption} screen={s.screen} label={s.label} caption={s.caption} />
            ))}
          </div>
        </section>
        <p className="uvm-note">
          These are drawn by a port of the firmware&apos;s own drawing code, not mock-ups: the same lens
          scanlines, font and thresholds as the device.
        </p>

        <div className="uvm-columns">
          <section aria-labelledby="uvm-parts">
            <h2 id="uvm-parts" className="home-h2">What&apos;s inside</h2>
            <ul className="uvm-parts">
              {PARTS.map((p) => (
                <li key={p.name}>
                  {p.href ? (
                    <a href={p.href} target="_blank" rel="noopener noreferrer">{p.name}</a>
                  ) : (
                    <span className="uvm-part-name">{p.name}</span>
                  )}
                  <span className="uvm-part-note">{p.note}</span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="uvm-how">
            <h2 id="uvm-how" className="home-h2">How it works</h2>
            <ul className="uvm-how">
              <li>
                <strong>Sleeps, samples, sleeps.</strong> It wakes every 30 seconds, spends about a second reading
                UVA, UVB and UVC, and goes back to deep sleep. The screen only redraws every 5 minutes, since a
                tri-color e-ink refresh takes about 15 seconds.
              </li>
              <li>
                <strong>Ignores the seagulls.</strong> It shows the median of the last five samples, so a hand, a
                towel or a bird over the sensor doesn&apos;t spike the reading.
              </li>
              <li>
                <strong>Estimates the UV index</strong> from the two bands that matter: UVI = 0.025 &times; UVB +
                0.0004 &times; UVA (in &micro;W/cm&sup2;). The coefficients are still marked &ldquo;calibrate
                me!&rdquo; in the code.
              </li>
              <li>
                <strong>Counts your sun dose.</strong> It adds up UV-index-hours and converts them to standard
                erythemal doses: one UVI-hour is 0.9 SED.
              </li>
              <li>
                <strong>One button.</strong> A short press flips between the aviators, each channel against its
                all-time record (kept in flash, so it survives a dead battery), and a chart of the last 6.5 hours
                with the dose. A long press saves the session and shows your last five.
              </li>
              <li>
                <strong>Knows when to quit.</strong> Below 3.5 V it saves the session and shows &ldquo;charge
                me!&rdquo; instead of browning out.
              </li>
            </ul>
          </section>
        </div>

        <section id="code" className="uvm-code" aria-labelledby="uvm-code-title">
          <div className="uvm-code-head">
            <div>
              <h2 id="uvm-code-title" className="home-h2">The code</h2>
              <p className="uvm-code-meta">
                <code>{FILE}</code> &middot; {lineCount} lines of Arduino C++ &middot; from{' '}
                <a href={`${UV_METER_REPO}/tree/${UV_METER_COMMIT}`} target="_blank" rel="noopener noreferrer">
                  rtsweeney/UV-Index-Meter @ {UV_METER_COMMIT.slice(0, 7)}
                </a>
              </p>
            </div>
            <div className="uvm-code-actions">
              <a href={DOWNLOAD} download className="btn btn-primary">Download .ino</a>
              <a href={UV_METER_REPO} target="_blank" rel="noopener noreferrer" className="btn btn-secondary">
                GitHub <span aria-hidden="true">&#8599;</span>
              </a>
            </div>
          </div>
          <p className="uvm-flash">
            To flash it: Arduino IDE with the ESP32 core, board &ldquo;Adafruit Feather ESP32 V2&rdquo;, and the
            &ldquo;Adafruit AS7331&rdquo; and &ldquo;Adafruit EPD&rdquo; libraries. Put the file in a folder named{' '}
            <code>uv_meter_v1_1/</code>, open it and Upload.
          </p>
          <CodeBlock source={firmware} label={`${FILE}, the meter's full source`} />
        </section>
      </div>

      <Footer />
    </main>
  );
}
