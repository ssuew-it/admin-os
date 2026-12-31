'use client'

import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import Sidebar from '../../components/Sidebar'
import UserMedal from '../../components/UserMedal'
import { TableSkeleton } from '../../components/Skeleton'
import { Award, CheckCircle2, Clock, Search, Sparkles } from 'lucide-react'
import type { AppUser } from '../../types'

interface TaskSummaryRow {
  owner_id: string | null
  status: string
}

interface TaskerRow {
  user: AppUser
  total: number
  done: number
  active: number
}

export default function TaskowiczePage() {
  const [rows, setRows] = useState<TaskerRow[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')

  useEffect(() => {
    const fetchData = async () => {
      const [usersRes, tasksRes] = await Promise.all([
        supabase
          .from('users')
          .select('*')
          .in('system_role', ['active', 'member', 'admin', 'superadmin'])
          .order('first_name', { ascending: true }),
        supabase.from('tasks').select('owner_id, status'),
      ])

      const users = (usersRes.data ?? []) as AppUser[]
      const tasks = (tasksRes.data ?? []) as TaskSummaryRow[]

      const counts = new Map<string, { total: number; done: number; active: number }>()
      for (const task of tasks) {
        if (!task.owner_id) continue
        const current = counts.get(task.owner_id) ?? { total: 0, done: 0, active: 0 }
        current.total += 1
        if (task.status === 'done') current.done += 1
        else current.active += 1
        counts.set(task.owner_id, current)
      }

      const built: TaskerRow[] = users
        .map((user) => {
          const stat = counts.get(user.id) ?? { total: 0, done: 0, active: 0 }
          return {
            user,
            total: stat.total,
            done: stat.done,
            active: stat.active,
          }
        })
        .sort((a, b) => {
          if (b.total !== a.total) return b.total - a.total
          if (b.done !== a.done) return b.done - a.done
          return `${a.user.first_name} ${a.user.last_name}`.localeCompare(
            `${b.user.first_name} ${b.user.last_name}`,
            'pl',
          )
        })

      setRows(built)
      setLoading(false)
    }

    fetchData()
  }, [])

  const filtered = rows.filter(({ user }) => {
    if (!search.trim()) return true
    const q = search.toLowerCase()
    const fullName = `${user.first_name} ${user.last_name}`.toLowerCase()
    return fullName.includes(q) || (user.org_function ?? '').toLowerCase().includes(q)
  })

  const maxTotal = Math.max(1, ...rows.map((r) => r.total))

  return (
    <div className="flex min-h-screen bg-slate-50 dark:bg-slate-900 transition-colors">
      <Sidebar />
      <main className="flex-1 min-w-0 md:ml-64 p-4 sm:p-8 pt-16 md:pt-8">
        <div className="max-w-5xl mx-auto space-y-6">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2.5 tracking-tight">
                <Award className="text-blue-500 shrink-0" size={28} />
                Taskowicze
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                Przegląd zaangażowania zespołu w podejmowanie i realizację zadań
              </p>
            </div>
            <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-blue-50/80 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800/50 text-xs font-semibold text-blue-700 dark:text-blue-300 self-start sm:self-auto">
              <Sparkles size={14} className="shrink-0" />
              Ordery nadaje Zarząd w zakładce Kadry
            </div>
          </div>

          {/* Search */}
          <div className="bg-white dark:bg-slate-800 p-2 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm">
            <div className="relative">
              <Search className="absolute left-3.5 top-2.5 text-slate-400" size={18} />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Szukaj osoby lub funkcji..."
                className="w-full pl-10 pr-4 py-2 bg-transparent text-sm text-slate-900 dark:text-white outline-none"
              />
            </div>
          </div>

          {/* Table */}
          <div className="bg-white dark:bg-slate-800 rounded-3xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden softly-lifted">
            {loading ? (
              <TableSkeleton rows={6} label="Ładowanie listy taskowiczów…" />
            ) : filtered.length === 0 ? (
              <div className="p-12 text-center text-slate-400 text-sm">
                Brak osób pasujących do wyszukiwania.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-900/40 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <th className="py-3.5 px-5">Osoba</th>
                      <th className="py-3.5 px-4">Podjęte zadania</th>
                      <th className="py-3.5 px-4 text-center">W trakcie</th>
                      <th className="py-3.5 px-5 text-center">Ukończone</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-700/50">
                    {filtered.map(({ user, total, done, active }) => {
                      const barWidth = total > 0 ? Math.max(8, Math.round((total / maxTotal) * 100)) : 0
                      return (
                        <tr
                          key={user.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-700/20 transition-colors"
                        >
                          <td className="py-3.5 px-5">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-9 h-9 rounded-full bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold text-xs shrink-0">
                                {user.first_name?.charAt(0)}
                                {user.last_name?.charAt(0)}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-bold text-sm text-slate-900 dark:text-white">
                                    {user.first_name} {user.last_name}
                                  </span>
                                  <UserMedal medal={user.task_medal} />
                                </div>
                                {user.org_function && (
                                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                    {user.org_function}
                                  </p>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 min-w-[170px]">
                            <div className="flex items-center gap-3">
                              <span className="text-sm font-extrabold text-slate-800 dark:text-slate-200 w-7">
                                {total}
                              </span>
                              <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-700/70 overflow-hidden max-w-[140px]">
                                <div
                                  className="h-full rounded-full bg-blue-500/80 dark:bg-blue-400/80 transition-all duration-500"
                                  style={{ width: `${barWidth}%` }}
                                />
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 dark:bg-slate-700/60 text-slate-600 dark:text-slate-300">
                              <Clock size={12} className="text-slate-400" />
                              {active}
                            </span>
                          </td>
                          <td className="py-3.5 px-5 text-center">
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400">
                              <CheckCircle2 size={12} />
                              {done}
                            </span>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  )
}
