import type { Topic } from '../api/types'

export const topics: { id: Topic; label: string; example: string }[] = [
  { id: 'returns', label: 'Returns', example: 'How long do I have to return an item?' },
  { id: 'delivery', label: 'Delivery', example: 'How can I track my delivery?' },
  { id: 'warranty', label: 'Warranty', example: 'What does the warranty cover?' },
  { id: 'payments', label: 'Payments', example: 'Which payment methods do you accept?' },
]
