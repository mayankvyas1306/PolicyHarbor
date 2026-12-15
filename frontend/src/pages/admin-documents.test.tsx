import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { currentVersion, listDocuments } from '../api/adminDocuments'
import AdminDocuments from './AdminDocuments'

vi.mock('../api/adminDocuments', () => ({
  currentVersion: vi.fn(),
  listDocuments: vi.fn(),
  removeDocument: vi.fn(),
}))

it('requests the expired filter and displays the server status', async () => {
  vi.mocked(currentVersion).mockResolvedValue({ kb_version: 1 })
  vi.mocked(listDocuments).mockImplementation(async ({ status }) => ({
    page: 1, page_size: 20, total: status === 'expired' ? 1 : 0,
    items: status === 'expired' ? [{
      id: 'returns', title: 'Old returns policy', topic: 'returns', version: '1', status: 'expired',
      expires_at: '2026-01-01T00:00:00Z', valid_from: '2025-01-01T00:00:00Z',
      created_at: '2025-01-01T00:00:00Z', uploaded_by: 'admin',
      content_hash: 'hash', needs_review: false, superseded_by: null,
    }] : [],
  }))
  const client = new QueryClient()
  render(<QueryClientProvider client={client}><AdminDocuments /></QueryClientProvider>)
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Expired' }))
  expect(await screen.findByRole('button', { name: 'Old returns policy' })).toBeVisible()
  expect(screen.getByRole('button', { name: 'Expired', pressed: true })).toBeVisible()
  expect(listDocuments).toHaveBeenCalledWith(expect.objectContaining({ status: 'expired', page: 1 }))
  client.clear()
})
