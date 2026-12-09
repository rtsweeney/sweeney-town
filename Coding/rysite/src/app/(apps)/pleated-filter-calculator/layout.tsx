import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Pleated Filter Calculator — Pressure Drop, Pleat Count & MERV | Sweeney Town',
  description:
    'Free pleated air filter calculator. Predict initial pressure drop with the Sothen & Tatarchuk seven-region flow model, find the optimal pleat count, and project fractional efficiency and MERV rating. Runs entirely in your browser.',
  keywords: [
    'pleated filter calculator',
    'filter pressure drop calculator',
    'pleat count optimization',
    'air filter pressure drop',
    'MERV rating estimator',
    'fractional efficiency',
    'HVAC filter design',
  ],
  openGraph: {
    title: 'Pleated Filter Calculator — Pressure Drop & Efficiency',
    description:
      'Model pressure drop, find the optimal pleat count, and project fractional efficiency and MERV for a pleated air filter — free, in your browser.',
    type: 'website',
  },
};

export default function PleatedFilterLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
