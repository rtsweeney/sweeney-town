import type { Metadata } from 'next';
import Image from 'next/image';
import AirEngineViewer from '@/components/AirEngineViewer';
import { PortsChart, PositionChart, PowerChart, PvCharts } from '@/components/AnalysisCharts';
import Breadcrumb from '@/components/Breadcrumb';
import CodeBlock from '@/components/CodeBlock';
import Footer from '@/components/Footer';
import ValveSection from '@/components/ValveSection';
import VernierDiscs from '@/components/VernierDiscs';
import { DISPLACEMENT_CAP, DISPLACEMENT_ROD } from '@/lib/airEngine';
import { AIR_ENGINE_CAD, AIR_ENGINE_GLB, AIR_ENGINE_LEGEND, AIR_ENGINE_STEP_ZIP } from '@/lib/airEngineCad';
// The same file the download link serves (next.config.mjs imports .m as text).
import analysis from '../../../../public/code/air-engine/valve_timing_analysis.m';

export const metadata: Metadata = {
  title: 'Compressed-Air Engine — 3D CAD, Airflow and Timing Analysis | Sweeney Town',
  description:
    'A double-acting engine that runs on 80 psi shop air, built for Rowan’s Thermofluid Sciences class. Its valve is thrown by a slotted rod instead of a cam, and its timing is set by a two-disc vernier in 2° steps. Run it in 3D, watch the air, and read the MATLAB timing analysis.',
  openGraph: {
    title: 'Compressed-Air Engine',
    description: 'A shop-air engine with a slotted-rod valve, in 3D with its airflow and timing analysis.',
    type: 'website',
  },
};

const FILE = 'valve_timing_analysis.m';
const DOWNLOAD = `/code/air-engine/${FILE}`;

/** A McMaster-Carr part, by the number its model carries in the CAD. */
function Mc({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <a href={`https://www.mcmaster.com/${id}/`} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

const PARTS: { name: string; note: React.ReactNode }[] = [
  { name: 'Power cylinder', note: '40 mm bore, 20 mm stroke and a 16 mm rod, double-acting. Bought, with no drawings' },
  { name: 'Timing cylinder (the valve)', note: '1¼ in aluminum with a 0.781 in bore, and a two-land spool on a ⅜ in rod' },
  { name: 'Slotted connecting rod', note: 'on a ½ in crank: 3 in to the slot’s near end, 3.52 in to its far end' },
  {
    name: 'Phase adjuster',
    note: 'the power crank, built up from two keyed discs and two index discs so its pin can be moved',
  },
  {
    name: 'Crankshaft and flywheel',
    note: 'three keyed 10 mm shafts joined by the two cranks, in ball bearings in four mounts, and a six-spoke flywheel',
  },
  {
    name: 'Off the shelf',
    note: (
      <>
        McMaster-Carr&apos;s <Mc id="1439K12">keyed 10 mm shafts</Mc>,{' '}
        <Mc id="5779K108">⅛ NPT push-to-connect fittings</Mc> for ¼ in tube, a{' '}
        <Mc id="6673K12">linear ball bearing</Mc> for the spool&apos;s rod,{' '}
        <Mc id="60355K501">ball bearings</Mc> for the power rod&apos;s ⅛ in pins, and{' '}
        <Mc id="1078N12">threaded rod</Mc> to the piston
      </>
    ),
  },
];

/** Where the slotted rod moves the valve's piston pin, through one turn of the crank. */
const DOMAINS: [string, React.ReactNode][] = [
  ['[0, 90)', <>the piston remains at <strong>TDC</strong></>],
  ['[90, 180)', <>the piston is acted on by the <strong>long end</strong> of the connecting rod</>],
  ['[180, 270)', <>the piston remains at <strong>BDC</strong></>],
  ['[270, 360)', <>the piston is acted on by the <strong>short end</strong> of the connecting rod</>],
];

export default function AirEnginePage() {
  const lineCount = analysis.replace(/\n$/, '').split('\n').length;
  const perTurn = 2 * DISPLACEMENT_CAP;

  return (
    <main>
      <div className="page-bg" />

      <div className="container">
        <div className="page-header">
          <Breadcrumb root={{ label: 'CAD & hardware', href: '/cad' }} current="Compressed-Air Engine" />
          <h1 className="section-title">
            <span className="gradient-text">Compressed-Air Engine</span>
          </h1>
          <p className="section-subtitle" style={{ marginBottom: 0 }}>
            Our team&apos;s engine for Rowan&apos;s Thermofluid Sciences class, built to run on 80 psi shop air. Its
            valve is thrown by a slotted rod instead of a cam, so the ports snap open and stay open: dwell, before we
            knew the word for it.
          </p>
        </div>

        <section id="cad" className="uvm-cad" aria-labelledby="aen-cad-title">
          <h2 id="aen-cad-title" className="sr-only">The engine in 3D</h2>
          <AirEngineViewer />
          <div className="uvm-cad-foot">
            <ul className="cadv-legend" aria-label="Materials">
              {AIR_ENGINE_LEGEND.map((key) => {
                const a = AIR_ENGINE_CAD.appearances[key];
                const swatch = key === 'aluminum' || key === 'steel' ? ` cadv-swatch-${key}` : a.metalness > 0.5 ? ' cadv-swatch-metal' : '';
                return (
                  <li key={key}>
                    <span
                      className={`cadv-swatch${swatch}`}
                      style={{ '--swatch': a.color } as React.CSSProperties}
                      aria-hidden="true"
                    />
                    <span>
                      <strong>{a.label}</strong>
                      {a.note}
                    </span>
                  </li>
                );
              })}
            </ul>
            <div className="uvm-code-actions">
              <a href={AIR_ENGINE_STEP_ZIP} download className="btn btn-primary">Download STEP (.zip, 0.7 MB)</a>
              <a href={AIR_ENGINE_GLB} download className="btn btn-secondary">.glb with tubing</a>
            </div>
          </div>
          <p className="uvm-note">
            Nearly everything is aluminum. The empty holes are for screws the model leaves out (they&apos;re drawn
            untapped), and the power cylinder came without drawings, so it&apos;s modeled from the outside. The tubing
            isn&apos;t in the CAD: it&apos;s drawn here from the build. The viewer sets the phase adjuster to 131°, where
            the engine ran best; the STEP is the assembly as the team saved it.
          </p>
        </section>

        <section id="valve" className="aen-block" aria-labelledby="aen-valve-title">
          <h2 id="aen-valve-title" className="home-h2">A valve that snaps</h2>
          <p className="aen-lede">
            Drive a valve&apos;s spool with an ordinary crank and rod and it moves in a sine wave: the ports crack open
            slowly and are only wide open for a moment. This rod drives the spool&apos;s pin through a slot 0.52 in
            long. For about a quarter turn the crank moves and the spool doesn&apos;t, as the slot slides past the pin;
            then the end of the slot catches it and throws the spool across. Each port opens in a few degrees and stays
            open for half a turn, so the power piston gets more air, sooner, every stroke. That&apos;s dwell, the job a
            cam usually does. Probably worse than a cam, but definitely cheaper.
          </p>
          <ValveSection />
        </section>

        <section id="phase" className="aen-block" aria-labelledby="aen-phase-title">
          <h2 id="aen-phase-title" className="home-h2">Two degrees at a time</h2>
          <VernierDiscs />
        </section>

        <div className="uvm-columns">
          <section aria-labelledby="aen-parts">
            <h2 id="aen-parts" className="home-h2">What&apos;s in it</h2>
            <ul className="uvm-parts aen-parts">
              {PARTS.map((p) => (
                <li key={p.name}>
                  <span className="uvm-part-name">{p.name}</span>
                  <span className="uvm-part-note">{p.note}</span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="aen-how">
            <h2 id="aen-how" className="home-h2">How it works</h2>
            <ul className="uvm-how">
              <li>
                <strong>Shop air in the middle.</strong> 80 psi comes in through ¼ in tubing to the middle of the timing
                cylinder, where the groove between the spool&apos;s two lands always holds it.
              </li>
              <li>
                <strong>Two ports, two loops.</strong> Depending on where the spool is, the groove feeds port A or port
                B. A loops over to the rod side of the power piston, B to the cap side through a passage in the cap end,
                so the air pushes the piston both ways: it&apos;s double-acting.
              </li>
              <li>
                <strong>Out the ends.</strong> Whichever side isn&apos;t being fed is open to an end of the valve&apos;s
                bore, and exhausts through the holes beside the inlet.
              </li>
              <li>
                <strong>One shaft, two cranks.</strong> The power piston turns the crankshaft and flywheel through its
                rod, and a second crank on the same shaft works the valve through the slotted rod.
              </li>
              <li>
                <strong>Timed by a vernier.</strong> Where the power crank&apos;s pin sits relative to the valve crank
                sets when the air switches over. It adjusts from 117° to 133° in 2° steps; 131° ran best.
              </li>
              <li>
                <strong>50 cm³ a turn.</strong> The 40 mm bore and 20 mm stroke sweep {DISPLACEMENT_CAP.toFixed(1)} cm³
                each way, {perTurn.toFixed(1)} cm³ a revolution, inside the class&apos;s 50 ± 3. (The rod side holds a
                little less, {DISPLACEMENT_ROD.toFixed(1)} cm³, since the 16 mm rod fills part of it.)
              </li>
            </ul>
          </section>
        </div>

        <section id="requirements" className="aen-block" aria-labelledby="aen-req-title">
          <h2 id="aen-req-title" className="home-h2">What the class asked for</h2>
          <p className="aen-lede">
            Every year until recently, Rowan&apos;s mechanical engineers in Thermofluid Sciences, a blend of
            thermodynamics, fluid mechanics and heat transfer, built an engine that runs on compressed air. Teams of
            four or five designed, built and tested one in three to four weeks, for 16 of the class&apos;s 30 practicum
            points.
          </p>
          <div className="aen-req">
            <div>
              <h3 className="aen-h3">The rules</h3>
              <ul className="aen-list">
                <li>Displace 50 ± 3 cm³ of air per revolution of the output shaft</li>
                <li>Connect to shop air through ¼ in plastic tubing</li>
                <li>Mount to the test stand&apos;s plate with machine screws only: no clamps</li>
                <li>Up to $60 for special materials</li>
              </ul>
            </div>
            <div>
              <h3 className="aen-h3">How it was scored</h3>
              <ul className="aen-list">
                <li>
                  <strong>On test day (7 points):</strong> running for a minute, reaching 1000 rpm, rpm against the rest
                  of the class (full marks over 3000), and rpm per kilogram (full marks under 1.5 kg)
                </li>
                <li>
                  <strong>Toleranced drawings (3 points):</strong> each team gave a pool of six parts, three of which
                  other teams machined and graded
                </li>
                <li>
                  <strong>A final report (6 points):</strong> the design, the analysis behind it, and how the engine did
                  against the class and its theoretical limits
                </li>
              </ul>
            </div>
          </div>
        </section>

        <section id="analysis" className="aen-block aen-paper" aria-labelledby="aen-analysis-title">
          <p className="aen-kicker">From the final report</p>
          <h2 id="aen-analysis-title" className="home-h2">Timing valve analysis, with a slotted connecting rod</h2>
          <p className="aen-byline">Ryan Sweeney &middot; MATLAB live script</p>

          <h3 className="aen-h3">Position analysis as a function of crank angle</h3>
          <p>
            The aim of this code is to analyze the sizes of the linkages that we need to most closely approximate a
            square wave on a graph of the timing cylinder&apos;s piston pin position as a function of crank angle.
          </p>
          <ul className="aen-params">
            <li><var>a</var> = 0.5 in, the crank</li>
            <li><var>b</var><sub>short</sub> = 3 in, the rod to the beginning of the slot</li>
            <li><var>b</var><sub>long</sub> = 3.52 in, the rod to the end of the slot</li>
            <li><var>c</var> = 0, the offset from the crank&apos;s centre to the piston</li>
            <li>Stroke = TDC − BDC = (<var>a</var> + <var>b</var><sub>short</sub>) − (<var>b</var><sub>long</sub> − <var>a</var>) = <strong>0.48 in</strong></li>
            <li>Power piston: 20 mm stroke (0.787 in), 40 mm bore (1.575 in)</li>
          </ul>
          <p>
            To calculate the piston height as a function of theta relative to the BDC position, we&apos;ll use the
            following equations:
          </p>
          <div
            className="aen-eq"
            role="math"
            aria-label="theta 2 equals the inverse sine of, c minus a sine theta, over b. d X equals a cosine theta plus b cosine theta 2."
          >
            <div>
              <var>θ</var>
              <sub>2</sub> = sin<sup>−1</sup>
              <span className="aen-paren" aria-hidden="true">(</span>
              <span className="aen-frac">
                <span>
                  <var>c</var> − <var>a</var> sin <var>θ</var>
                </span>
                <span>
                  <var>b</var>
                </span>
              </span>
              <span className="aen-paren" aria-hidden="true">)</span>
            </div>
            <div>
              <var>dX</var> = <var>a</var> cos <var>θ</var> + <var>b</var> cos <var>θ</var>
              <sub>2</sub>
            </div>
          </div>
          <p>
            With the slotted connecting rod design, the crank only moves the piston throughout certain domains of
            theta. The following is how the piston pin travels:
          </p>
          <ul className="aen-domains">
            {DOMAINS.map(([range, what]) => (
              <li key={range}>
                <span className="aen-domain-range">{range}</span>
                <span>{what}</span>
              </li>
            ))}
          </ul>
          <p>
            Next, we&apos;ll analyze this data and compare it to having a square wave with &ldquo;lightswitch
            timing&rdquo;, where the position of the piston goes immediately to the other side of the cylinder.
          </p>
          <PositionChart />

          <h3 className="aen-h3">Determining the ports&apos; functions depending on crank angle</h3>
          <p>
            When looking at the timing cylinder&apos;s container, there are a few important measurements that must be
            identified. The following are measurements from the pin in the BDC position.
          </p>
          <div className="aen-dims">
            <figure>
              <Image
                src="/cad/air-engine/spool-dims.jpg"
                alt="The spool and its rod in SOLIDWORKS, dimensioned from the link pin's hole: 2.75 in to the first land's near face, 3.01 in to its far face, 3.74 in to the second land's near face, and 4.00 in to its far face."
                width={1200}
                height={405}
                sizes="(max-width: 900px) 100vw, 860px"
              />
              <figcaption>The spool, from the pin</figcaption>
            </figure>
            <figure>
              <Image
                src="/cad/air-engine/valve-dims.jpg"
                alt="The timing cylinder in section in SOLIDWORKS with the spool at BDC, dimensioned from the pin to the edges of its ports: 2.99, 3.24, 3.49, 3.74, 3.99 and 4.24 in."
                width={1200}
                height={673}
                sizes="(max-width: 900px) 100vw, 860px"
              />
              <figcaption>The ports, from the pin at BDC</figcaption>
            </figure>
          </div>
          <PortsChart />

          <h3 className="aen-h3">Determining the phase angle</h3>
          <p>
            Here, we&apos;ll compare the differences between the crank angles when the different ports open and close.
          </p>
          <pre className="aen-out" aria-label="The script's output: the high-pressure air to the right side, then to the left, by index, around each switch">
            {`>> disp(phase(:,115:123))
   115   116   117   118   119   120   121   122   123
    -1    -1    -1     0     0     0     0     0     0
     0     0     0     0     0     0     1     1     1

>> disp(phase(:,302:310))
   302   303   304   305   306   307   308   309   310
     0     0     0     0     0     0    -1    -1    -1
     1     1     1     0     0     0     0     0     0`}
          </pre>
          <p>
            The right side&apos;s air cuts off at exactly 117 degrees while the left side begins to receive air at 121
            degrees.
          </p>
          <p>
            On the travel back the air to the left side cuts off at (304 − 180) = 124 degrees and then goes back to
            flowing to the right side at (308 − 180) = 128 degrees. This difference is to be expected with this design
            due to the geometry behind the lengths of the linkages. This length difference can be seen in the jump on
            the Position vs Crank Angle graph as the small hiccup below BDC.
          </p>
          <p>
            Knowing this, we&apos;ve decided to make the admission angle be ~5 degrees. Typically this value is between
            5 and 10, however that&apos;s with continuous sinusoidal motion. With the fast travel between top and bottom
            dead center, being able to have a smaller admission angle becomes possible. We will, however, have an
            adjustable crank to connect to the power cylinder. It will be centered at 125 degrees and have 4 positions,
            each offset 2 degrees to allow for an eight degree adjustment in either direction.{' '}
            <strong>This will allow our range to be from 117–133 degrees.</strong>
          </p>
          <p className="aen-callout">
            <strong>
              Our final phase angle was experimentally found to work best at 131 degrees, therefore the admission
              angle is 11 degrees.
            </strong>
          </p>
          <p>
            Next, to finish it, I&apos;m going to plot the position of the timing piston against the position of the
            power piston for a comparison to get to a PVT diagram.
          </p>
          <PowerChart />
          <PvCharts />
        </section>

        <section id="code" className="uvm-code" aria-labelledby="aen-code-title">
          <div className="uvm-code-head">
            <div>
              <h2 id="aen-code-title" className="home-h2">The script</h2>
              <p className="uvm-code-meta">
                <code>{FILE}</code> &middot; {lineCount} lines of MATLAB &middot; the live script above, as code
              </p>
            </div>
            <div className="uvm-code-actions">
              <a href={DOWNLOAD} download className="btn btn-primary">Download .m</a>
            </div>
          </div>
          <CodeBlock source={analysis} label={`${FILE}, the timing analysis's full source`} language="matlab" />
        </section>
      </div>

      <Footer />
    </main>
  );
}
