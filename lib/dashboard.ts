interface BoardTask {
  status: string
  deadline: string | null
  owner_id: string | null
  is_zarzad: boolean
}

interface BoardUser {
  id: string
}

/** YYYY-MM-DD in the browser's time zone; toISOString() would shift late-evening dates to UTC. */
export function localDateString(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** Pierwszy i ostatni dzień miesiąca jako daty lokalne (toISOString() w Polsce gubi ostatni dzień). */
export function monthRange(date: Date): { first: string; last: string } {
  const y = date.getFullYear(), m = date.getMonth()
  return { first: localDateString(new Date(y, m, 1)), last: localDateString(new Date(y, m + 1, 0)) }
}

/** Poniedziałek 00:00 bieżącego tygodnia; niedziela należy do tygodnia, który się kończy. */
export function startOfWeek(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - (date.getDay() + 6) % 7)
}

/** Zadanie jest po terminie dopiero następnego dnia, nie w dniu terminu. */
export function isOverdueTask(task: { status: string; deadline: string | null }, today: string): boolean {
  return task.status !== 'done' && !!task.deadline && task.deadline.slice(0, 10) < today
}

/** Deadlines are calendar dates, so "within 24 h" means due today or tomorrow; overdue tasks count too. */
export function isUrgentTask(task: BoardTask, today: string): boolean {
  if (task.status === 'done' || !task.deadline) return false
  const [y, m, d] = today.split('-').map(Number)
  const tomorrow = localDateString(new Date(y, m - 1, d + 1))
  return task.deadline.slice(0, 10) <= tomorrow
}

/** Same rule as the general view of the task board (app/tasks). Display filter only — RLS still applies. */
export function isVisibleOnBoard(task: BoardTask, user: BoardUser | null, isAdmin: boolean): boolean {
  if (task.is_zarzad) return false
  if (isAdmin) return true
  // Członek widzi swoje zadania i zadania nieprzypisane (wspólne)
  return !task.owner_id || (!!user && task.owner_id === user.id)
}

export function sortTasksForOverview<T extends BoardTask>(tasks: T[]): T[] {
  return [...tasks].sort((a, b) => {
    const doneDiff = Number(a.status === 'done') - Number(b.status === 'done')
    if (doneDiff !== 0) return doneDiff
    if (a.deadline === b.deadline) return 0
    if (!a.deadline) return 1
    if (!b.deadline) return -1
    return a.deadline < b.deadline ? -1 : 1
  })
}
