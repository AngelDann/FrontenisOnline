const PRELOAD_RELOAD_KEY = 'frontenis_preload_reloaded_build';

export const APP_BUILD_ID: string =
  typeof __APP_BUILD_ID__ === 'string' && __APP_BUILD_ID__.trim()
    ? __APP_BUILD_ID__.trim()
    : 'dev';

export function isNewerBuild(remoteBuildId: unknown): boolean {
  if (APP_BUILD_ID === 'dev') return false;
  if (typeof remoteBuildId !== 'string') return false;
  const trimmed = remoteBuildId.trim();
  if (!trimmed || trimmed === 'dev') return false;
  return trimmed !== APP_BUILD_ID;
}

export async function fetchRemoteBuildId(): Promise<string | null> {
  if (APP_BUILD_ID === 'dev') return null;
  try {
    const res = await fetch(`/api/version?_t=${Date.now()}`, {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { buildId?: unknown };
    return typeof data.buildId === 'string' && data.buildId.trim() ? data.buildId.trim() : null;
  } catch {
    return null;
  }
}

export function reloadToLatestVersion(): void {
  window.location.reload();
}

/**
 * Si un deploy eliminó un chunk antiguo y el navegador intenta cargarlo dinámicamente,
 * recarga una sola vez por build para obtener el índice nuevo.
 */
export function installPreloadErrorRecovery(): void {
  if (typeof window === 'undefined' || APP_BUILD_ID === 'dev') return;
  window.addEventListener('vite:preloadError', (event) => {
    try {
      const lastReloaded = window.sessionStorage.getItem(PRELOAD_RELOAD_KEY);
      if (lastReloaded === APP_BUILD_ID) return;
      window.sessionStorage.setItem(PRELOAD_RELOAD_KEY, APP_BUILD_ID);
    } catch {
      // sessionStorage no disponible
    }
    event.preventDefault();
    reloadToLatestVersion();
  });
}
