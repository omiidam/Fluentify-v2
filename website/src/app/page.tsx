import { getSiteSnapshot } from '@/lib/snapshot';
import { LandingPage } from '@/components/landing-page';

export const dynamic = 'force-static';

export default function HomePage() {
  return <LandingPage initial={getSiteSnapshot()} />;
}
