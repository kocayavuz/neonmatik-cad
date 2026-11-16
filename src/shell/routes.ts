export type AppRoute = 'generator' | 'letters' | 'workshop';

export function routeFromHash(hash = window.location.hash): AppRoute {
  const path = hash.replace(/^#/, '') || '/';
  if (path.startsWith('/workshop') || path.startsWith('/taller')) return 'workshop';
  if (path.startsWith('/letters') || path.startsWith('/corporea') || path.includes('modo=corporea')) {
    return 'letters';
  }
  return 'generator';
}

export function hrefFor(route: AppRoute): string {
  switch (route) {
    case 'letters':
      return '#/letters';
    case 'workshop':
      return '#/workshop';
    default:
      return '#/generator';
  }
}
