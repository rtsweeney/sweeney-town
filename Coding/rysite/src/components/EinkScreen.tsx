import { useId } from 'react';
import { EINK_H, EINK_W, aviatorsScreen, type EinkPaths } from '@/lib/eink';

/**
 * One of the UV meter's e-ink screens, rendered at build time from a port of the
 * firmware's own drawing code (src/lib/eink.ts). Pass `uvi` for the aviators
 * screen, or `screen` (with a `label` for screen readers) for any other.
 */
export default function EinkScreen({
  uvi,
  screen,
  label,
  caption,
}: {
  uvi?: number;
  screen?: EinkPaths;
  label?: string;
  caption?: string;
}) {
  const { black, red, dither } = screen ?? aviatorsScreen(uvi ?? 0);
  const name = label ?? `The meter's e-ink screen showing a UV index of ${uvi}`;
  // Unique per screen, since a page can show several.
  const patternId = `eink-dither-${useId().replace(/:/g, '')}`;
  return (
    <figure className="eink">
      <div className="eink-bezel">
        <svg viewBox={`0 0 ${EINK_W} ${EINK_H}`} shapeRendering="crispEdges" role="img" aria-label={name}>
          {dither && (
            <defs>
              <pattern id={patternId} patternUnits="userSpaceOnUse" width="2" height="1">
                <rect width="1" height="1" className="eink-ink" />
              </pattern>
            </defs>
          )}
          <rect width={EINK_W} height={EINK_H} className="eink-paper" />
          {dither && <path d={dither} fill={`url(#${patternId})`} />}
          <path d={black} className="eink-ink" />
          <path d={red} className="eink-red" />
        </svg>
      </div>
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}
