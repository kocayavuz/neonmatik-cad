export type AppRoute = 'generator' | 'letters';

export function routeFromHash(hash = window.location.hash): AppRoute {
  const path = hash.replace(/^#/, '') || '/';
  // Legacy workshop / taller bookmarks land on generator.
  if (path.startsWith('/workshop') || path.startsWith('/taller')) return 'generator';
  if (path.startsWith('/letters') || path.startsWith('/corporea') || path.includes('modo=corporea')) {
    return 'letters';
  }
  return 'generator';
}

export function hrefFor(route: AppRoute): string {
  switch (route) {
    case 'letters':
      return '#/letters';
    default:
      return '#/generator';
  }
}
