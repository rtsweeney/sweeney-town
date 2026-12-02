'use client';

import dynamic from 'next/dynamic';
import type { CadModel } from '@/lib/uvMeterCad';

// three.js only runs in the browser, and only this page needs it.
const CadViewer = dynamic(() => import('@/components/CadViewer'), {
  ssr: false,
  loading: () => (
    <div className="cadv">
      <div className="cadv-stage">
        <p className="cadv-status" role="status">Loading the model…</p>
      </div>
    </div>
  ),
});

export default function CadViewerLoader({ model }: { model: CadModel }) {
  return <CadViewer model={model} />;
}
