import { isWindowsStylePath } from '@/lib/path-breadcrumbs'

export { getParentPath, splitPathToBreadcrumbs, normalizeNavigatedPath } from '@/lib/path-breadcrumbs'

/** Yerel (Windows dahil) ya da uzak yolun son parçası. */
export function getBaseName(path: string): string {
  const separator = isWindowsStylePath(path) ? /[\\/]+/ : /\/+/

  return path.split(separator).findLast((part) => part.length > 0) ?? path
}
