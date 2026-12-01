import Link from 'next/link';
import Footer from '@/components/Footer';
import AppIcon from '@/components/AppIcon';
import BuildCard from '@/components/BuildCard';
import NflPreview from '@/components/home/NflPreview';
import BeerPreview from '@/components/home/BeerPreview';
import CartonPreview from '@/components/home/CartonPreview';
import { FEATURED_APPS, MORE_APPS } from '@/lib/apps';
import { BUILDS } from '@/lib/builds';
import { getNflPreview } from '@/lib/nflPreview';

export default function Home() {
  // Static page: this is the build's clock. The matchup re-checks in the browser.
  const renderedAt = Date.now();
  const nfl = getNflPreview(renderedAt);
  const previews: Record<string, React.ReactNode> = {
    'nfl-elo': <NflPreview data={nfl} renderedAt={renderedAt} />,
    'beers-per-beer': <BeerPreview />,
    'carton-packing': <CartonPreview />,
  };

  return (
    <main>
      <div className="page-bg" />

      <section className="container home-hero">
        <h1 className="home-title">
          <span className="gradient-text">Sweeney Town</span>
        </h1>
        <p className="home-lede">
          This is my website. I like to post open-source tools and projects here. Hope it helps.
        </p>
      </section>

      <section className="container" aria-label="Most used">
        <div className="feature-grid">
          {FEATURED_APPS.map((app) => (
            <article key={app.slug} className={`feature-card accent-${app.accent}`}>
              <div className="feature-preview">{previews[app.slug]}</div>
              <div className="feature-body">
                <h2 className="feature-title">
                  <Link href={app.href} className="stretched-link">{app.shortName}</Link>
                  <span className="arrow" aria-hidden="true">&rarr;</span>
                </h2>
                <p className="feature-tagline">{app.tagline}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="container home-section" aria-labelledby="more">
        <div className="home-section-head">
          <h2 id="more" className="home-h2">Also in town</h2>
          <Link href="/apps" className="home-more-link">All apps &rarr;</Link>
        </div>
        <ul className="more-grid">
          {MORE_APPS.map((app) => (
            <li key={app.slug} className={`more-item accent-${app.accent}`}>
              <span className="more-icon"><AppIcon name={app.icon} size={20} /></span>
              <span className="more-text">
                <Link href={app.href} className="stretched-link more-name">{app.shortName}</Link>
                <span className="more-tagline">{app.tagline}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="container home-section" aria-labelledby="cad">
        <h2 id="cad" className="home-h2">CAD &amp; hardware</h2>
        <div className="builds-grid">
          {BUILDS.map((build) => <BuildCard key={build.slug} build={build} compact />)}
        </div>
      </section>

      <Footer />
    </main>
  );
}
