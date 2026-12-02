import { onBeforeUnmount, onMounted, ref } from 'vue'

const formatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Copenhagen',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

function danishDate(): string {
  const parts = formatter.formatToParts(new Date())
  const year = parts.find((part) => part.type === 'year')?.value
  const month = parts.find((part) => part.type === 'month')?.value
  const day = parts.find((part) => part.type === 'day')?.value
  if (!year || !month || !day) throw new Error('Dansk dato kunne ikke formateres.')
  return `${year}-${month}-${day}`
}

export function useDanishToday() {
  const today = ref(danishDate())
  let timer: ReturnType<typeof setTimeout> | undefined

  function update(): void {
    today.value = danishDate()
  }

  function schedule(): void {
    update()
    timer = setTimeout(schedule, 60_000 - Date.now() % 60_000)
  }

  onMounted(() => {
    schedule()
    window.addEventListener('focus', update)
    document.addEventListener('visibilitychange', update)
  })

  onBeforeUnmount(() => {
    clearTimeout(timer)
    window.removeEventListener('focus', update)
    document.removeEventListener('visibilitychange', update)
  })

  return { today, update }
}
