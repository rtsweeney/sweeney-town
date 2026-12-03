import { AIR_COLOR, AIR_LABEL, type Air } from '@/lib/airEngine';

const AIRS: Air[] = ['supply', 'exhaust', 'shut'];

/** What the air's colours mean, wherever the page draws air. */
export default function AirKey({ className = '' }: { className?: string }) {
  return (
    <ul className={`aen-airkey ${className}`} aria-label="Air colours">
      {AIRS.map((a) => (
        <li key={a}>
          <span className="aen-airkey-dot" style={{ background: AIR_COLOR[a] }} aria-hidden="true" />
          {AIR_LABEL[a]}
        </li>
      ))}
    </ul>
  );
}
