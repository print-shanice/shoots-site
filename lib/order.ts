export type Side = 'before' | 'after'

/** The list with one id moved next to another. Unknown ids leave it as it is. */
export function moved(ids: readonly string[], id: string, beside: string, side: Side): string[] {
  if (id === beside || !ids.includes(id) || !ids.includes(beside)) return [...ids]
  const rest = ids.filter((x) => x !== id)
  rest.splice(rest.indexOf(beside) + (side === 'after' ? 1 : 0), 0, id)
  return rest
}
