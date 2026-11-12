export type AppRoute = 'generator' | 'letters' | 'lightbox' | 'workshop';

export function routeFromHash(hash = window.location.hash): AppRoute {
  const path = hash.replace(/^#/, '') || '/';
  if (path.startsWith('/workshop') || path.startsWith('/taller')) return 'workshop';
  if (path.startsWith('/letters') || path.startsWith('/corporea') || path.includes('modo=corporea')) return 'letters';
  if (path.startsWith('/lightbox') || path.startsWith('/luminosos')) return 'lightbox';
  return 'generator';
}

export function hrefFor(route: AppRoute): string {
  switch (route) {
    case 'workshop':
      return '#/workshop';
    case 'letters':
      return '#/letters';
    case 'lightbox':
      return '#/lightbox';
    default:
      return '#/generator';
  }
}
