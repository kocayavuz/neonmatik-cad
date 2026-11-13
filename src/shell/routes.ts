export type AppRoute = 'generator';

export function routeFromHash(_hash = window.location.hash): AppRoute {
  return 'generator';
}

export function hrefFor(_route: AppRoute): string {
  return '#/generator';
}
