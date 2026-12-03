import type { Metadata } from 'next';
import Footer from '@/components/Footer';
import BuildCard from '@/components/BuildCard';
import { BUILDS } from '@/lib/builds';

export const metadata: Metadata = {
  title: 'CAD & Hardware | Sweeney Town',
  description:
    'Things Ryan Sweeney has designed to be made: an indoor ice ax of aluminum and wood, cut from 12 × 24 in sheets, an ESP32 e-ink beach UV index meter with its 3D CAD and full Arduino code, and a compressed-air engine with a slotted-rod valve, its airflow and its MATLAB timing analysis.',
};

export default function CadPage() {
  return (
    <main>
      <div className="page-bg" />

      <div className="container">
        <div className="page-header">
          <h1 className="section-title">
            <span className="gradient-text">CAD &amp; hardware</span>
          </h1>
          <p className="section-subtitle" style={{ marginBottom: 0 }}>
            Things you can hold.
          </p>
        </div>

        <div className="builds-grid">
          {BUILDS.map((build) => <BuildCard key={build.slug} build={build} />)}
        </div>
      </div>

      <Footer />
    </main>
  );
}
