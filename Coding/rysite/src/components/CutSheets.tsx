import { ICE_AX_SHEETS, NEST, SHEET, type Sheet } from '@/lib/iceAxSheets';

const PAD = 24; // mm of room around the sheet for its dimensions

/** One sheet, to scale: the 12 × 24 in blank, the plates nested in it, holes and pockets. */
function SheetDrawing({ sheet, compact = false }: { sheet: Sheet; compact?: boolean }) {
  const { width: w, height: h } = SHEET;
  const pad = compact ? 2 : PAD;
  return (
    <svg
      className={`cut-sheet cut-sheet-${sheet.id}`}
      viewBox={`${-pad} ${-pad} ${w + 2 * pad} ${h + 2 * pad}`}
      role="img"
      aria-label={`A 12 by 24 inch sheet of ${sheet.material.toLowerCase()}, ${sheet.thickness} thick, with ${sheet.parts
        .map((p) => p.label.toLowerCase())
        .join(' and ')} nested in it`}
    >
      <rect className="cut-sheet-blank" x={0} y={0} width={w} height={h} />
      {sheet.parts.map((part, i) => (
        <g key={i}>
          <path className="cut-sheet-part" d={part.d} fillRule="evenodd" />
          {!compact && part.pockets.map((p, j) => <path key={j} className="cut-sheet-pocket" d={p.d} />)}
        </g>
      ))}
      {!compact && (
        <g className="cut-sheet-dims">
          <line x1={0} y1={-6} x2={w} y2={-6} />
          <line x1={0} y1={-10} x2={0} y2={-2} />
          <line x1={w} y1={-10} x2={w} y2={-2} />
          <text x={w / 2} y={-10}>12 in</text>
          <line x1={w + 6} y1={0} x2={w + 6} y2={h} />
          <line x1={w + 2} y1={0} x2={w + 10} y2={0} />
          <line x1={w + 2} y1={h} x2={w + 10} y2={h} />
          <text x={w + 10} y={h / 2} transform={`rotate(90 ${w + 10} ${h / 2})`}>24 in</text>
        </g>
      )}
    </svg>
  );
}

/** The two sheets the Ice Ax is cut from, with what goes on each. */
export default function CutSheets() {
  const [wood, aluminum] = ['wood', 'aluminum'].map((id) => ICE_AX_SHEETS.find((s) => s.id === id)!);
  const pocketDepths = wood.parts.map((p) => p.pockets[0]?.depth).filter(Boolean);
  return (
    <div className="cut-sheets">
      <figure className="cut-sheet-figure">
        <SheetDrawing sheet={wood} />
        <figcaption>
          <strong>
            {wood.material}, {wood.thickness} <span className="cut-sheet-count">× 2</span>
          </strong>
          The left and right outer plates. One sheet per ax. Dashed: pockets for the screw heads and the
          nuts, {pocketDepths.join(' and ')} mm deep, each on its plate&apos;s outer face.
        </figcaption>
      </figure>
      <figure className="cut-sheet-figure">
        <SheetDrawing sheet={aluminum} />
        <figcaption>
          <strong>
            {aluminum.material}, {aluminum.thickness} <span className="cut-sheet-count">× 1</span>
          </strong>
          Two center plates: one sheet does the pair.
        </figcaption>
      </figure>
      <p className="cut-sheet-nest">
        The nest is Packing_Config&apos;s own, turned {NEST.angle}° so its bounding box squares up with the
        sheet: {NEST.nest[0].toFixed(1)} × {NEST.nest[1].toFixed(1)} mm inside {SHEET.width.toFixed(1)} ×{' '}
        {SHEET.height.toFixed(1)}, with {NEST.margins[0].toFixed(1)} mm to spare at each side and{' '}
        {NEST.margins[2].toFixed(1)} mm at each end. The two plates come within {NEST.gap.toFixed(1)} mm of each
        other: room for a laser or a waterjet, too tight for a ⅛ in router bit.
      </p>
    </div>
  );
}

/** A small, undimensioned sheet, for the build card. */
export function CutSheetThumb({ id }: { id: 'wood' | 'aluminum' }) {
  return <SheetDrawing sheet={ICE_AX_SHEETS.find((s) => s.id === id)!} compact />;
}
