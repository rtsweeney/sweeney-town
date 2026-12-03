import Image from 'next/image';
import Link from 'next/link';
import { CutSheetThumb } from '@/components/CutSheets';
import type { BuildEntry, BuildLink } from '@/lib/builds';

/**
 * Each build's picture, by slug: renders of the CAD in its colours, made from the site's
 * own 3D viewer by scripts/render-cad-cards.js (on white, so they take the card's tint).
 */
const VISUALS: Record<string, () => React.ReactNode> = {
  'uv-index-meter': () => (
    <Image
      className="build-render"
      src="/cad/uv-index-meter/render.jpg"
      alt="The UV index meter in 3D: a translucent red case with clear gaskets, a stainless button, and its e-ink screen showing UV 6.8 in a pair of aviators"
      width={475}
      height={436}
    />
  ),
  'indoor-ice-ax': () => (
    <div className="iceax-pair">
      <Image
        className="build-render"
        src="/cad/indoor-ice-ax/render.jpg"
        alt="The Indoor Ice Ax in 3D: wooden outer plates around an aluminum center plate, with steel bolts and belting on the pick"
        width={252}
        height={486}
      />
      <CutSheetThumb id="wood" />
    </div>
  ),
  'air-engine': () => (
    <Image
      className="build-render"
      src="/cad/air-engine/render.jpg"
      alt="The compressed-air engine in 3D: a square power cylinder and a round valve cylinder on an aluminum base plate, yellow tubing looping between their fittings, and rods running to a built-up crankshaft and six-spoke flywheel"
      width={498}
      height={355}
    />
  ),
};

function LinkTo({ link, className }: { link: BuildLink; className: string }) {
  if (link.external) {
    return (
      <a href={link.href} className={className} target="_blank" rel="noopener noreferrer">
        {link.label} <span aria-hidden="true">&#8599;</span>
      </a>
    );
  }
  if (link.href.endsWith('.zip')) {
    return <a href={link.href} className={className} download>{link.label}</a>;
  }
  return <Link href={link.href} className={className}>{link.label}</Link>;
}

/** `compact` is the homepage's version: the picture, the name and one line. */
export default function BuildCard({ build, compact = false }: { build: BuildEntry; compact?: boolean }) {
  const external = build.href.startsWith('http');
  return (
    <article id={compact ? undefined : build.slug} className={`build-card accent-${build.accent}`}>
      <div className="build-visual">{VISUALS[build.slug]?.()}</div>
      <div className="build-body">
        {!compact && <p className="build-kind">{build.kind}</p>}
        <h3 className="build-title">
          <LinkTo link={{ label: build.name, href: build.href, external }} className="stretched-link" />
          {compact && <span className="arrow" aria-hidden="true">&rarr;</span>}
        </h3>
        <p className="build-tagline">{build.tagline}</p>
        {!compact && (
          <>
            <div className="project-tech-tags">
              {build.tags.map((tag) => (
                <span key={tag} className="project-tech-tag">{tag}</span>
              ))}
            </div>
            <div className="build-links">
              {build.links.map((link) => <LinkTo key={link.href} link={link} className="build-link" />)}
            </div>
          </>
        )}
      </div>
    </article>
  );
}
