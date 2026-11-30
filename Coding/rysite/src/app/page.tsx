import Link from 'next/link';
import Footer from '@/components/Footer';
import AppIcon from '@/components/AppIcon';
import BuildCard from '@/components/BuildCard';
import NflPreview from '@/components/home/NflPreview';
import BeerPreview from '@/components/home/BeerPreview';
import CartonPreview from '@/components/home/CartonPreview';
import { APPS, FEATURED_APPS, MORE_APPS, appBySlug } from '@/lib/apps';
import { BUILDS } from '@/lib/builds';
import { getNflPreview } from '@/lib/nflPreview';

/** One word per most-used app, each a link to it. */
const HEADLINE = [
  { word: 'Odds', slug: 'nfl-elo' },
  { word: 'Beers', slug: 'beers-per-beer' },
  { word: 'Boxes', slug: 'carton-packing' },
];

export default function Home() {
  // Static page: this is the build's clock. The matchup re-checks in the browser.
  const renderedAt = Date.now();
  const nfl = getNflPreview(renderedAt);
  const previews: Record<string, React.ReactNode> = {
    'nfl-elo': <NflPreview data={nfl} renderedAt={renderedAt} />,
    'beers-per-beer': <BeerPreview />,
    'carton-packing': <CartonPreview />,
  };
  // Everyone who lives here: every app and every build.
  const population = APPS.length + BUILDS.length;

  return (
    <main>
      <div className="page-bg" />

      <section className="container home-hero">
        <p className="town-sign">
          <span className="sr-only">Sweeney Town, population {population}</span>
          <span aria-hidden="true">Sweeney Town</span>
          <span aria-hidden="true">Pop. {population}</span>
        </p>
        <h1 className="home-title">
          {HEADLINE.map(({ word, slug }, i) => {
            const app = appBySlug(slug);
            return (
              <span key={slug}>
                {i > 0 && ' '}
                <Link href={app.href} className={`home-title-word accent-${app.accent}`}>
                  {word}<span className="home-title-dot">.</span>
                </Link>
              </span>
            );
          })}
        </h1>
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
