export type EntryNameProblem = 'empty' | 'reserved' | 'invalidCharacter'

const WINDOWS_INVALID_CHARACTERS = /[\\/:*?"<>|]/

/** Tek bir dosya/klasör adını denetler; ad bir yol parçası olarak güvenliyse null döner. */
export function findEntryNameProblem(
  name: string,
  options: { windows?: boolean } = {},
): EntryNameProblem | null {
  if (name.trim().length === 0) {
    return 'empty'
  }

  if (name === '.' || name === '..') {
    return 'reserved'
  }

  if (name.includes('/') || name.includes('\0')) {
    return 'invalidCharacter'
  }

  return options.windows && WINDOWS_INVALID_CHARACTERS.test(name) ? 'invalidCharacter' : null
}
