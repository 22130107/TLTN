// PostgREST caps a single response. Callers must order by a stable, unique key.
export async function readPlacePages<T>(
  request: (from: number, to: number) => PromiseLike<{
    data: T[] | null
    error: unknown
    count: number | null
  }>,
) {
  const rows: T[] = []
  let count = Infinity
  while (rows.length < count) {
    const page = await request(rows.length, rows.length + 999)
    if (page.error) throw page.error
    if (!page.data?.length) break
    rows.push(...page.data)
    if (page.count !== null) count = page.count
  }
  return rows
}
