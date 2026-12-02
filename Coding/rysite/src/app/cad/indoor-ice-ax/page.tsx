import type { Metadata } from 'next';
import Breadcrumb from '@/components/Breadcrumb';
import CadViewerLoader from '@/components/CadViewerLoader';
import CutSheets from '@/components/CutSheets';
import Footer from '@/components/Footer';
import { ICE_AX_ZIP } from '@/lib/builds';
import { ICE_AX_CAD, ICE_AX_GLB, ICE_AX_STEP_ZIP } from '@/lib/iceAxCad';

export const metadata: Metadata = {
  title: 'Indoor Ice Ax — 3D CAD and Cut Sheets | Sweeney Town',
  description:
    'An ice ax for training at the climbing gym: an aluminum center plate between two wooden outer plates, bolted with McMaster hardware. Spin it in 3D, see how a pair is cut from three 12 × 24 in sheets, and download the STEP and SOLIDWORKS files.',
};

export default function IndoorIceAxPage() {
  return (
    <main>
      <div className="page-bg" />

      <div className="container">
        <div className="page-header">
          <Breadcrumb root={{ label: 'CAD & hardware', href: '/cad' }} current="Indoor Ice Ax" />
          <h1 className="section-title">
            <span className="gradient-text">Indoor Ice Ax</span>
          </h1>
          <p className="section-subtitle" style={{ marginBottom: 0 }}>
            An ice ax to use while rock climbing at the gym. An aluminum plate, the pick and the spine, is
            sandwiched between two wooden plates and bolted through with McMaster square head screws and flange
            nuts. Every plate comes out of a 12&quot; &times; 24&quot; sheet.
          </p>
        </div>

        <section id="cad" className="iceax-cad" aria-labelledby="iceax-cad-title">
          <h2 id="iceax-cad-title" className="sr-only">The ax in 3D</h2>
          <CadViewerLoader model={ICE_AX_CAD} />
          <div className="uvm-cad-foot">
            <ul className="cadv-legend" aria-label="Materials">
              {Object.entries(ICE_AX_CAD.appearances).map(([key, a]) => (
                <li key={key}>
                  <span className={`cadv-swatch cadv-swatch-${key}`} aria-hidden="true" />
                  <span>
                    <strong>{a.label}</strong>
                    {a.note}
                  </span>
                </li>
              ))}
            </ul>
            <div className="uvm-code-actions">
              <a href={ICE_AX_STEP_ZIP} download className="btn btn-primary">Download STEP (.zip, 0.5 MB)</a>
              <a href={ICE_AX_ZIP} download className="btn btn-secondary">SOLIDWORKS files</a>
              <a href={ICE_AX_GLB} download className="btn btn-secondary">.glb</a>
            </div>
          </div>
        </section>

        <section id="sheets" className="iceax-sheets" aria-labelledby="iceax-sheets-title">
          <h2 id="iceax-sheets-title" className="home-h2">A pair from three sheets</h2>
          <p className="iceax-sheets-lede">
            All three plates share one outline, and two of them nest head to tail in a 12&quot; &times; 24&quot;
            sheet. So a pair of axes is two sheets of ½&quot; wood, each giving one ax its left and right plates,
            and one sheet of 0.090&quot; aluminum for both center plates. Drawn to scale from the CAD.
          </p>
          <CutSheets />
        </section>
      </div>

      <Footer />
    </main>
  );
}
