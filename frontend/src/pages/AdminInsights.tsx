import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '../api/client'
import { EmptyState, ErrorBanner, Spinner } from '../components/UI'
import { errorMessage } from '../lib/utils'

interface QuestionInsights {
  days: number
  total_questions: number
  items: { intent: string; label: string; count: number }[]
}

export default function AdminInsights() {
  const [days, setDays] = useState(30)
  const insights = useQuery({
    queryKey: ['question-insights', days],
    queryFn: () => api.get<QuestionInsights>('/admin/insights', { params: { days } }),
  })

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Question insights</h1>
          <p className="mt-2 text-slate-600">See the most frequent types of customer questions.</p>
        </div>
        <label className="flex items-center gap-2 text-sm font-medium">
          Date range
          <select className="topic-select" value={days} onChange={event => setDays(Number(event.target.value))}>
            {[7, 30, 90].map(range => <option key={range} value={range}>Last {range} days</option>)}
          </select>
        </label>
      </div>
      {insights.isLoading && <Spinner />}
      {insights.error && <ErrorBanner message={errorMessage(insights.error)} />}
      {insights.data && (
        insights.data.items.length ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
            <p className="mb-5 text-lg font-semibold">{insights.data.total_questions.toLocaleString()} customer questions</p>
            <ul className="space-y-4">
              {insights.data.items.map(item => (
                <li key={item.intent}>
                  <div className="mb-1.5 flex justify-between gap-4">
                    <span>{item.label}</span>
                    <strong className="tabular-nums">{item.count.toLocaleString()}</strong>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-blue-50" aria-hidden="true">
                    <div className="h-full rounded-full bg-blue-600" style={{ width: `${100 * item.count / insights.data.total_questions}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : <EmptyState title="No customer questions in this period" />
      )}
    </div>
  )
}
