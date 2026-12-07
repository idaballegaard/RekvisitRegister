export function formatProjectDate(date: string): string {
  return new Intl.DateTimeFormat('da-DK', {
    day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00.000Z`))
}

export function formatProjectDateRange(startDate: string, endDate: string): string {
  const fullDate = new Intl.DateTimeFormat('da-DK', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  })
  const start = new Date(`${startDate}T00:00:00.000Z`)
  const end = new Date(`${endDate}T00:00:00.000Z`)
  if (startDate === endDate) return fullDate.format(start)
  const startFormatter = start.getUTCFullYear() === end.getUTCFullYear()
    ? new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short', timeZone: 'UTC' })
    : fullDate
  return `${startFormatter.format(start)} – ${fullDate.format(end)}`
}
