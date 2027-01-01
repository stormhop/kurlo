export function openExternalURL(url: string) {
  if (window.runtime?.BrowserOpenURL) {
    window.runtime.BrowserOpenURL(url);
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

export const KURLO_UPDATES_URL = 'https://github.com/stormhop/kurlo/releases';

export const KURLO_DOCS_URL = 'https://kurlo.dev/docs/';

export const KURLO_BOOSTY_URL = 'https://boosty.to/kurlo';

export const KURLO_BUG_REPORT_URL = 'https://github.com/stormhop/kurlo/issues/new?template=bug_report.yml';

export const KURLO_DISCUSSIONS_URL = 'https://github.com/stormhop/kurlo/discussions';

export const KURLO_TIP_URL = 'https://www.donationalerts.com/r/evgeny_storm';

export function kurloDocsURL(query = '') {
  const text = query.trim();
  return text ? `${KURLO_DOCS_URL}?q=${encodeURIComponent(text)}` : KURLO_DOCS_URL;
}
