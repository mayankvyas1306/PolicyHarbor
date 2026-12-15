import type { Topic } from '../api/types'
import { topics } from '../lib/topics'

export default function TopicSelect({ value, onChange, emptyLabel, disabled }: {
  value: Topic | ''
  onChange: (value: Topic | '') => void
  emptyLabel: string
  disabled?: boolean
}) {
  return (
    <select
      value={value}
      disabled={disabled}
      onChange={event => onChange(event.target.value as Topic | '')}
      className="topic-select"
    >
      <option value="">{emptyLabel}</option>
      {topics.map(topic => <option key={topic.id} value={topic.id}>{topic.label}</option>)}
    </select>
  )
}
