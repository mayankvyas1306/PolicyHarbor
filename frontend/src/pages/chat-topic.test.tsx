import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { sendMessage } from '../api/chat'
import Chat from './Chat'

vi.mock('../api/chat', () => ({ sendMessage: vi.fn() }))
vi.mock('../api/conversations', () => ({
  listConversations: vi.fn().mockResolvedValue([]),
  getMessages: vi.fn().mockResolvedValue([]),
  deleteConversation: vi.fn(),
}))

it('sends the selected topic and displays the returned source', async () => {
  vi.mocked(sendMessage).mockResolvedValue({
    answer: 'Eligible items include a one-year warranty.',
    cached: false,
    conversation_id: 'conversation',
    needs_human: false,
    citations: [{
      chunk_id: 'chunk',
      document_id: 'document',
      page: 2,
      snippet: 'Eligible items include a one-year warranty.',
      title: 'Warranty policy',
      version: '2',
    }],
  })
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
  render(<QueryClientProvider client={queryClient}><Chat /></QueryClientProvider>)

  const user = userEvent.setup()
  await user.selectOptions(screen.getByLabelText('Limit to topic'), 'warranty')
  await user.type(screen.getByRole('textbox', { name: 'Your support question' }), 'What does warranty cover?')
  await user.click(screen.getByRole('button', { name: 'Send message' }))

  expect(sendMessage).toHaveBeenCalledWith('What does warranty cover?', undefined, 'warranty')
  const source = await screen.findByText(/Warranty policy.*v2.*page 2/)
  await user.click(source)
  expect(screen.getByRole('blockquote')).toHaveTextContent('one-year warranty')
})
