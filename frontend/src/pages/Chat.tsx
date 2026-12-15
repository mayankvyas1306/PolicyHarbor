import { useEffect, useRef, useState } from 'react'
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BookOpen, Compass, Menu, MessageSquare, Plus, Send, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { listConversations, getMessages, deleteConversation } from '../api/conversations'
import { sendMessage } from '../api/chat'
import type { Message, Topic } from '../api/types'
import { errorMessage, relativeDate } from '../lib/utils'
import { ConfirmDialog, ErrorBanner, Spinner } from '../components/UI'
import TopicSelect from '../components/TopicSelect'
import { topics } from '../lib/topics'

const historyPageSize = 20

export default function Chat() {
  const queryClient = useQueryClient()
  const [selected, setSelected] = useState<string>()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [topic, setTopic] = useState<Topic | ''>('')
  const [confirm, setConfirm] = useState<string>()
  const chatContent = useRef<HTMLDivElement>(null)
  const conversations = useInfiniteQuery({
    queryKey: ['conversations'],
    queryFn: ({ pageParam }) => listConversations(historyPageSize, pageParam),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => last.length === historyPageSize ? pages.length * historyPageSize : undefined,
  })
  const history = [...new Map(conversations.data?.pages.flat().map(item => [item.id, item])).values()]
  const messages = useQuery({
    queryKey: ['messages', selected],
    queryFn: () => getMessages(selected!),
    enabled: Boolean(selected),
  })

  const send = useMutation({
    mutationFn: (text: string) => sendMessage(text, selected, topic || undefined),
    onSuccess: (response, text) => {
      const time = new Date().toISOString()
      queryClient.setQueryData(['messages', response.conversation_id], (previous: Message[] = []) => [
        ...previous,
        { id: crypto.randomUUID(), role: 'user', content: text, citations: null, created_at: time },
        { id: crypto.randomUUID(), role: 'assistant', content: response.answer,
          citations: response.citations, created_at: time,
          cached: response.cached },
      ])
      setSelected(response.conversation_id)
      setDraft('')
      void queryClient.invalidateQueries({ queryKey: ['conversations'] })
      void queryClient.invalidateQueries({ queryKey: ['question-insights'] })
    },
    onError: error => toast.error(errorMessage(error)),
  })

  const remove = useMutation({
    mutationFn: deleteConversation,
    onSuccess: (_, id) => {
      if (selected === id) setSelected(undefined)
      queryClient.removeQueries({ queryKey: ['messages', id] })
      void queryClient.invalidateQueries({ queryKey: ['conversations'] })
      setConfirm(undefined)
    },
    onError: error => toast.error(errorMessage(error)),
  })

  useEffect(() => {
    const content = chatContent.current
    if (content) content.scrollTop = content.scrollHeight
  }, [messages.data, send.isPending])

  function submit() {
    const text = draft.trim()
    if (text && !send.isPending && !messages.isLoading && !messages.error) send.mutate(text)
  }

  function newChat() {
    setSelected(undefined)
    setDraft('')
    setTopic('')
    setMobileOpen(false)
  }

  const suggestions = topic ? topics.filter(item => item.id === topic) : topics
  return (
    <div className="chat-workspace">
      <aside className={`chat-sidebar ${mobileOpen ? 'is-open' : ''}`} aria-label="Conversation history">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Conversations</h2>
          <button className="mobile-history" aria-label="Close conversation history" onClick={() => setMobileOpen(false)}><X size={19} /></button>
        </div>
        <button className="new-chat" disabled={send.isPending} onClick={newChat}><Plus size={18} />New chat</button>
        <div className="space-y-1 overflow-y-auto">
          {conversations.isLoading && <Spinner />}
          {conversations.error && <ErrorBanner message={errorMessage(conversations.error)} />}
          {conversations.data && !history.length && <p className="text-sm text-slate-600">No conversations yet.</p>}
          {history.map(conversation => (
            <div key={conversation.id} className={`conversation-item ${selected === conversation.id ? 'is-selected' : ''}`}>
              <button
                className="min-w-0 flex-1 text-left"
                disabled={send.isPending || remove.isPending}
                aria-current={selected === conversation.id ? 'true' : undefined}
                onClick={() => { setSelected(conversation.id); setDraft(''); setTopic(''); setMobileOpen(false) }}
              >
                <span className="block truncate text-sm font-medium">
                  {conversation.title || 'Conversation'}
                </span>
                <span className="text-xs text-slate-600">{relativeDate(conversation.created_at)}</span>
              </button>
              <button
                className="conversation-delete"
                aria-label="Delete conversation"
                disabled={send.isPending || remove.isPending}
                onClick={() => setConfirm(conversation.id)}
              ><Trash2 size={16} /></button>
            </div>
          ))}
          {conversations.hasNextPage && (
            <button className="new-chat mt-2 w-full" disabled={conversations.isFetching} onClick={() => void conversations.fetchNextPage()}>
              {conversations.isFetchingNextPage ? 'Loading…' : 'Load older chats'}
            </button>
          )}
        </div>
      </aside>

      <section className="chat-panel">
        <header className="chat-panel-header">
          <button className="mobile-history" aria-label="Open conversation history" onClick={() => setMobileOpen(!mobileOpen)}><Menu size={21} /></button>
          <div className="chat-header-icon"><MessageSquare size={20} aria-hidden="true" /></div>
          <div>
            <h1>Support assistant</h1>
            <p>Policy Harbor Retail</p>
          </div>
        </header>

        <div className="chat-content" aria-live="polite" ref={chatContent}>
          {messages.isLoading && <Spinner />}
          {messages.error && <ErrorBanner message={errorMessage(messages.error)} />}
          {!messages.data?.length && !messages.isLoading && !messages.error && !send.isPending && (
            <div className="chat-welcome">
              <div className="welcome-icon"><Compass size={32} aria-hidden="true" /></div>
              <h2>How can we help?</h2>
              <p>Ask in your own words and find answers in Policy Harbor's support policies.</p>
              <div className="suggestion-grid">
                {suggestions.map(item => (
                  <button key={item.id} onClick={() => { setTopic(item.id); setDraft(item.example) }}>
                    <strong>{item.label}</strong>
                    <span>{item.example}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {messages.data?.map(message => <MessageBubble key={message.id} message={message} />)}
          {send.isPending && (
            <>
              <p className="message-bubble from-user">{send.variables}</p>
              <p className="text-sm text-slate-600" role="status">Looking up the policy...</p>
            </>
          )}
        </div>

        <form
          className="chat-composer"
          onSubmit={event => { event.preventDefault(); submit() }}
        >
          <label className="composer-topic">
            Limit to topic
            <TopicSelect value={topic} onChange={setTopic} emptyLabel="All topics" disabled={send.isPending} />
          </label>
          <div className="composer-input">
            <textarea
              aria-label="Your support question"
              value={draft}
              maxLength={4000}
              disabled={send.isPending}
              onChange={event => setDraft(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault()
                  submit()
                }
              }}
              placeholder="Ask a question about a policy..."
              rows={2}
            />
            <button type="submit" aria-label="Send message" disabled={!draft.trim() || send.isPending || messages.isLoading || Boolean(messages.error)}>
              <Send size={18} />
            </button>
          </div>
        </form>
      </section>

      {confirm && <ConfirmDialog title="Delete conversation?" message="This permanently deletes the conversation and its messages." danger onClose={() => setConfirm(undefined)} onConfirm={() => remove.mutate(confirm)} />}
    </div>
  )
}

function MessageBubble({ message }: { message: Message }) {
  return (
    <article className={`message-bubble ${message.role === 'user' ? 'from-user' : 'from-assistant'}`}>
      <p>{message.content}</p>
      {message.cached && <p className="mt-2 text-xs font-medium text-blue-800">Cached answer</p>}
      {!!message.citations?.length && (
        <div className="mt-3 space-y-2">
          {message.citations.map(source => (
            <details key={source.chunk_id} className="citation">
              <summary>
                <BookOpen size={15} aria-hidden="true" />
                <span>{source.title} · v{source.version}{source.page != null && ` · page ${source.page}`}</span>
              </summary>
              <blockquote>{source.snippet}</blockquote>
            </details>
          ))}
        </div>
      )}
    </article>
  )
}
