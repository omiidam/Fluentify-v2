export const APP_PACKAGE = 'app.fluentify.mobile';
export const FALLBACK_DOWNLOAD =
  'https://github.com/omiidam/Fluentify-v2/releases/latest';

export function releaseDownloadUrl(url?: string | null) {
  const cleaned = String(url || '').trim();
  if (cleaned && /^https?:\/\//i.test(cleaned)) return cleaned;
  return FALLBACK_DOWNLOAD;
}

export function isAndroidUserAgent(userAgent?: string | null) {
  return /Android/i.test(String(userAgent || ''));
}

export function androidIntentUrl(downloadUrl: string) {
  return `intent://open#Intent;scheme=fluentify;package=${APP_PACKAGE};S.browser_fallback_url=${encodeURIComponent(downloadUrl)};end`;
}

/* On Android, ask the browser to launch the installed APK with fluentify://open.
   Chrome uses S.browser_fallback_url when the app is absent. A visibility
   timeout covers browsers that ignore that fallback, then sends the visitor
   to the release download. Other platforms go straight to the release. */
export function openAppOrDownload(downloadUrl?: string | null, userAgent?: string | null) {
  const target = releaseDownloadUrl(downloadUrl);
  if (typeof window === 'undefined') return target;
  if (!isAndroidUserAgent(userAgent || navigator.userAgent)) {
    window.location.href = target;
    return target;
  }
  const intent = androidIntentUrl(target);
  let leftPage = false;
  const onVisibility = () => {
    if (document.hidden) leftPage = true;
  };
  document.addEventListener('visibilitychange', onVisibility);
  window.location.href = intent;
  window.setTimeout(() => {
    document.removeEventListener('visibilitychange', onVisibility);
    if (!leftPage && !document.hidden) window.location.href = target;
  }, 2200);
  return intent;
}
