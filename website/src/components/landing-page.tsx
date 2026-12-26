'use client';

import { useEffect, useState } from 'react';
import { AnalyzeSpotlight } from '@/components/analyze-spotlight';
import { AnnouncementBar, MaintenanceBanner } from '@/components/announcement-bar';
import { AppPreview } from '@/components/app-preview';
import { ChatDemo } from '@/components/chat-demo';
import { Faq } from '@/components/faq';
import { Features } from '@/components/features';
import { Footer } from '@/components/footer';
import { Hero } from '@/components/hero';
import { Navbar } from '@/components/navbar';
import { PathSection } from '@/components/path-section';
import { ReleasesSection } from '@/components/releases-section';
import { StatsBand } from '@/components/stats-band';
import { StudyPlan } from '@/components/study-plan';
import { fetchSiteSummary, mergeSummary, type SiteSummary } from '@/lib/site';

export function LandingPage({ initial }: { initial: SiteSummary }) {
  const [summary, setSummary] = useState<SiteSummary>(initial);

  useEffect(() => {
    let stopped = false;
    let controller: AbortController | null = null;

    async function refresh() {
      try {
        controller?.abort();
        controller = new AbortController();
        const live = await fetchSiteSummary(controller.signal);
        if (!stopped && live) setSummary((previous) => mergeSummary(previous, live));
      } catch {
        /* The static snapshot and the last live copy stay on screen. */
      }
    }

    void refresh();
    const timer = window.setInterval(refresh, 60000);
    const onVisibility = () => {
      if (!document.hidden) void refresh();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      stopped = true;
      controller?.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return (
    <div className="relative min-h-screen bg-[#0b0d12] text-[#f1f0f3]">
      <AnnouncementBar announcements={summary.announcements || []} />
      <MaintenanceBanner maintenance={summary.maintenance} />
      <Navbar downloadUrl={summary.release?.download_url} />
      <main>
        <Hero summary={summary} />
        <AnalyzeSpotlight />
        <Features summary={summary} />
        <StatsBand summary={summary} />
        <AppPreview summary={summary} />
        <PathSection summary={summary} />
        <ChatDemo />
        <StudyPlan />
        <ReleasesSection summary={summary} />
        <Faq />
      </main>
      <Footer summary={summary} />
    </div>
  );
}
