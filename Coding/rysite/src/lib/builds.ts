// ── CAD & hardware: things designed to be made ─────────────────────────────────
// The physical counterpart to src/lib/apps.ts. The /cad page, the homepage
// section, the footer and the /apps de-duplication all read from here, so
// adding a model or a device means adding one entry (and, if it has one, a
// visual in src/components/BuildCard.tsx).

import type { AppAccent } from './apps';

export interface BuildLink {
  label: string;
  href: string;
  /** Off-site: opens in a new tab. */
  external?: boolean;
}

export interface BuildEntry {
  slug: string;
  name: string;
  kind: 'CAD' | 'Electronics';
  /** One short line, with some attitude. Cards and lists. */
  tagline: string;
  tags: string[];
  accent: AppAccent;
  /** Where the card's title goes: this site's page for it, or the CAD itself. */
  href: string;
  links: BuildLink[];
}

/** Commit of rtsweeney/UV-Index-Meter that public/code/uv-index-meter/ was copied from. */
export const UV_METER_COMMIT = '3ec62533b1f4255fbffa3cecedfd85533ac2ea61';
export const UV_METER_REPO = 'https://github.com/rtsweeney/UV-Index-Meter';

/** The native parts and assemblies, under their original names so the assemblies resolve. */
export const ICE_AX_ZIP = '/cad/indoor-ice-ax/indoor-ice-ax-solidworks.zip';
/** The assembly and the two-up nest, as STEP. */
const ICE_AX_STEP_ZIP = '/cad/indoor-ice-ax/indoor-ice-ax-step.zip';

export const BUILDS: BuildEntry[] = [
  {
    slug: 'uv-index-meter',
    name: 'Beach UV Index Meter',
    kind: 'Electronics',
    tagline: 'Knows when you’re cooked.',
    tags: ['ESP32', 'E-ink', 'Deep sleep', 'Arduino C++', 'STEP'],
    accent: 'gold',
    href: '/cad/uv-index-meter',
    links: [
      { label: 'Spin the CAD in 3D', href: '/cad/uv-index-meter#cad' },
      { label: 'Read the code', href: '/cad/uv-index-meter#code' },
      { label: 'GitHub', href: UV_METER_REPO, external: true },
    ],
  },
  {
    slug: 'air-engine',
    name: 'Compressed-Air Engine',
    kind: 'CAD',
    tagline: 'Probably worse than a cam. Definitely cheaper.',
    tags: ['SOLIDWORKS', 'MATLAB', '80 psi shop air', 'Aluminum', 'STEP'],
    accent: 'purple',
    href: '/cad/air-engine',
    links: [
      { label: 'Run it in 3D', href: '/cad/air-engine#cad' },
      { label: 'See the 2° adjuster', href: '/cad/air-engine#phase' },
      { label: 'Read the analysis', href: '/cad/air-engine#analysis' },
    ],
  },
  {
    slug: 'indoor-ice-ax',
    name: 'Indoor Ice Ax',
    kind: 'CAD',
    tagline: 'For the gym, not the glacier.',
    tags: ['SOLIDWORKS', 'Aluminum + wood', '12 × 24 in sheets', 'McMaster fasteners', 'Climbing'],
    accent: 'cyan',
    href: '/cad/indoor-ice-ax',
    links: [
      { label: 'Spin it in 3D', href: '/cad/indoor-ice-ax#cad' },
      { label: 'See the cut sheets', href: '/cad/indoor-ice-ax#sheets' },
      { label: 'Download the STEP files', href: ICE_AX_STEP_ZIP },
    ],
  },
];

/** A link that stays on this site: the build's own page, or its card on /cad. */
export function siteHref(build: BuildEntry): string {
  return build.href.startsWith('/') ? build.href : `/cad#${build.slug}`;
}

/** Every off-site link a build already shows — so the Sanity "Elsewhere" list can skip repeats. */
export const BUILD_EXTERNAL_LINKS = new Set(
  BUILDS.flatMap((b) => [b.href, ...b.links.map((l) => l.href)]).filter((h) => h.startsWith('http')),
);
