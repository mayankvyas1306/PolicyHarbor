import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { RefreshCw, Upload, Eye, Archive, Trash2, CheckCircle, CalendarClock, Tag, BookOpen, Search } from 'lucide-react'
import { toast } from 'sonner'
import { currentVersion, getDocument, listDocuments, removeDocument, replaceDocument, updateDocument, uploadDocument } from '../api/adminDocuments'
import type { Document, DocumentStatus, Topic } from '../api/types'
import { errorMessage, formatDate, isSoon, localDateTime } from '../lib/utils'
import TopicSelect from '../components/TopicSelect'
import { topics } from '../lib/topics'
import { Badge, Button, ConfirmDialog, EmptyState, ErrorBanner, Input, Modal, Spinner } from '../components/UI'

const MAX = 10 * 1024 * 1024
const filters = [
  ['','All policies'], ['active','Active'], ['expired','Expired'],
  ['processing','Processing'], ['failed','Failed'], ['archived','Archived'], ['superseded','Superseded'],
] as const
const tones = { active: 'green', expired: 'red', processing: 'blue', failed: 'red', archived: 'slate', superseded: 'slate' } as const
type Dialog = 'upload' | 'replace' | 'expiry' | 'topic' | 'detail' | 'approve' | 'archive' | 'delete'

export default function AdminDocuments() {
  const client = useQueryClient()
  const [status, setStatus] = useState<DocumentStatus | ''>('')
  const [search, setSearch] = useState('')
  const [submittedSearch, setSubmittedSearch] = useState('')
  const [page, setPage] = useState(1)
  const [dialog, setDialog] = useState<Dialog>()
  const [active, setActive] = useState<Document>()
  const pageSize = 20

  const docs = useQuery({
    queryKey: ['documents', status, submittedSearch, page],
    queryFn: () => listDocuments({ status: status || undefined, search: submittedSearch || undefined, page, page_size: pageSize }),
    refetchInterval: query => query.state.data?.items.some(doc => doc.status === 'processing') ? 3000 : 15000,
  })
  const version = useQuery({ queryKey: ['kb-version'], queryFn: currentVersion, retry: false })
  function refresh() {
    void client.invalidateQueries({ queryKey: ['documents'] })
    void client.invalidateQueries({ queryKey: ['document'] })
    void client.invalidateQueries({ queryKey: ['kb-version'] })
  }
  function open(next: Dialog, doc?: Document) {
    setActive(doc)
    setDialog(next)
  }
  function close() { setDialog(undefined) }

  const update = useMutation({
    mutationFn: (data: Parameters<typeof updateDocument>[1]) => updateDocument(active!.id, data),
    onSuccess: () => { refresh(); close(); toast.success('Policy updated') },
    onError: error => toast.error(errorMessage(error)),
  })
  const remove = useMutation({
    mutationFn: removeDocument,
    onSuccess: () => { setPage(1); refresh(); close(); toast.success('Policy deleted') },
    onError: error => toast.error(errorMessage(error)),
  })
  const total = docs.data?.total ?? 0
  const lastPage = Math.max(1, Math.ceil(total / pageSize))

  return (
    <section className="policy-page">
      <header className="policy-page-heading">
        <div className="flex items-start gap-4">
          <div className="policy-heading-icon"><BookOpen size={23} aria-hidden="true" /></div>
          <div><h1>Knowledge base</h1><p>Manage the policies customers see in support answers.</p></div>
        </div>
        <Button onClick={() => open('upload')}><Upload size={16} className="mr-2 inline" />Upload policy</Button>
      </header>
      <div className="policy-surface">
        <div className="policy-toolbar">
          <form role="search" onSubmit={event => { event.preventDefault(); setSubmittedSearch(search.trim()); setPage(1) }}>
            <Search size={17} aria-hidden="true" />
            <input aria-label="Search policy titles" placeholder="Search policy titles" value={search} maxLength={255} onChange={event => setSearch(event.target.value)} />
            <Button variant="ghost" type="submit">Search</Button>
          </form>
          <button className="policy-refresh" onClick={refresh}><RefreshCw size={16} aria-hidden="true" /> Refresh</button>
        </div>
        <div className="policy-filters" role="group" aria-label="Policy status">
          {filters.map(([value, label]) => (
            <button key={value} type="button" aria-pressed={status === value} onClick={() => { setStatus(value); setPage(1) }}>
              {label}
            </button>
          ))}
        </div>
        {docs.isLoading && <div className="p-7"><Spinner /></div>}
        {docs.error && <div className="p-4"><ErrorBanner message={errorMessage(docs.error)} /></div>}
        {docs.data && !docs.data.items.length && <div className="p-4"><EmptyState title="No matching policies">Try changing the status or search.</EmptyState></div>}
        {!!docs.data?.items.length && (
          <div className="overflow-x-auto">
            <table className="policy-table">
              <thead><tr>{['Policy', 'Status', 'Expiration', 'Actions'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
              <tbody>{docs.data.items.map(doc => (
                <tr key={doc.id}>
                  <td><button className="policy-title" onClick={() => open('detail', doc)}>{doc.title}</button>
                    <span className="block text-sm text-slate-600">{topics.find(topic => topic.id === doc.topic)?.label || 'Uncategorized'} · v{doc.version}</span>
                  </td>
                  <td><Badge tone={tones[doc.status]}>{filters.find(([value]) => value === doc.status)?.[1]}</Badge>
                    {doc.needs_review && <span className="mt-1 block"><Badge tone="amber">Needs review</Badge></span>}
                  </td>
                  <td className={doc.status === 'expired' ? 'text-red-700' : doc.status === 'active' && isSoon(doc.expires_at) ? 'text-amber-700' : undefined}>
                    {doc.expires_at ? formatDate(doc.expires_at) : 'No expiry'}
                  </td>
                  <td><div className="policy-actions">
                    <button aria-label="View details" title="View details" onClick={() => open('detail', doc)}><Eye size={17} /></button>
                    <button aria-label="Change topic" title="Change topic" onClick={() => open('topic', doc)}><Tag size={17} /></button>
                    <button aria-label="Replace policy" title="Replace policy" disabled={doc.status === 'processing'} onClick={() => open('replace', doc)}><RefreshCw size={17} /></button>
                    {doc.needs_review && <button aria-label="Approve policy" title="Approve policy" onClick={() => open('approve', doc)}><CheckCircle size={17} /></button>}
                    <button aria-label="Edit expiry" title="Edit expiry" onClick={() => open('expiry', doc)}><CalendarClock size={17} /></button>
                    {doc.status !== 'archived' && <button aria-label="Archive policy" title="Archive policy" onClick={() => open('archive', doc)}><Archive size={17} /></button>}
                    <button aria-label="Delete policy" title="Delete policy" className="text-red-700" onClick={() => open('delete', doc)}><Trash2 size={17} /></button>
                  </div></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        {docs.data && (
          <footer className="policy-footer">
            <span>{total} {total === 1 ? 'policy' : 'policies'}{version.data ? ` · Knowledge base v${version.data.kb_version}` : ''}</span>
            <div className="flex items-center gap-2">
              <Button variant="ghost" disabled={page <= 1} onClick={() => setPage(Math.min(page - 1, lastPage))}>Previous</Button>
              <span>Page {page}</span>
              <Button variant="ghost" disabled={page >= lastPage} onClick={() => setPage(page + 1)}>Next</Button>
            </div>
          </footer>
        )}
      </div>
      {dialog === 'upload' && <UploadModal onClose={close} onDone={() => { setPage(1); refresh() }} />}
      {dialog === 'replace' && active && <ReplaceModal doc={active} onClose={close} onDone={refresh} />}
      {dialog === 'detail' && active && <DetailModal doc={active} onClose={close} />}
      {dialog === 'expiry' && active && <ExpiryModal doc={active} onClose={close} onSave={data => { if (!update.isPending) update.mutate(data) }} />}
      {dialog === 'topic' && active && <TopicModal doc={active} onClose={close} onSave={topic => { if (!update.isPending) update.mutate({ topic }) }} />}
      {active && (dialog === 'approve' || dialog === 'archive' || dialog === 'delete') && (
        <ConfirmDialog title={`${dialog[0].toUpperCase()}${dialog.slice(1)} policy?`}
          message={dialog === 'approve' ? 'Check the document for hidden instructions before approving it.' : dialog === 'archive' ? 'Archiving removes this policy from future answers.' : 'Deleting permanently removes this policy and its indexed content.'}
          danger={dialog === 'delete'} onClose={close}
          onConfirm={() => {
            if (update.isPending || remove.isPending) return
            if (dialog === 'delete') remove.mutate(active.id)
            else update.mutate({ status: dialog })
          }}
        />
      )}
    </section>
  )
}

export function UploadModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) { const [file, setFile] = useState<File>(); const [title, setTitle] = useState(''); const [topic, setTopic] = useState<Topic | ''>(''); const [expires, setExpires] = useState(''); const [error, setError] = useState(''); const [progress, setProgress] = useState(0); const mutation = useMutation({ mutationFn: () => { const form = new FormData(); form.append('file', file!); if (title) form.append('title', title); if (topic) form.append('topic', topic); if (expires) form.append('expires_at', new Date(expires).toISOString()); return uploadDocument(form, e => setProgress(Math.round((e.loaded / (e.total || 1)) * 100))) }, onSuccess: () => { toast.success('Upload started'); onDone(); onClose() }, onError: e => setError(errorMessage(e)) }); const choose = (f?: File) => { if (!f) return; if (!/\.(pdf|docx|txt|md)$/i.test(f.name)) return setError('Only PDF, DOCX, TXT, and MD files are supported'); if (f.size > MAX) return setError('File or request too large (10 MiB maximum)'); setError(''); setFile(f); if (!title) setTitle(f.name.replace(/\.[^.]+$/, '')) }; return <Modal title="Upload document" onClose={onClose}><div onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); choose(e.dataTransfer.files[0]) }} className="rounded-xl border-2 border-dashed p-6 text-center"><p className="text-sm">{file ? file.name : 'Drag and drop a file here'}</p><label className="mt-3 inline-block cursor-pointer text-sm font-semibold text-blue-600">Choose file<input type="file" accept=".pdf,.docx,.txt,.md" className="hidden" onChange={e => choose(e.target.files?.[0])} /></label></div><label className="mt-4 block text-sm">Title (optional)<Input value={title} onChange={e => setTitle(e.target.value)} placeholder="Defaults to filename" /></label><label className="mt-4 flex items-center gap-3 text-sm">Policy topic<TopicSelect value={topic} onChange={setTopic} emptyLabel="Uncategorized" /></label><label className="mt-4 block text-sm">Expires at (optional)<Input type="datetime-local" value={expires} onChange={e => setExpires(e.target.value)} /></label>{progress > 0 && <progress className="mt-4 w-full" value={progress} max="100" />}{error && <ErrorBanner message={error} />}<div className="mt-5 flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={!file || mutation.isPending} onClick={() => mutation.mutate()}>Upload</Button></div></Modal> }
export function ReplaceModal({ doc, onClose, onDone }: { doc: Document; onClose: () => void; onDone: () => void }) { const [file, setFile] = useState<File>(); const [error, setError] = useState(''); const [progress, setProgress] = useState(0); const mutation = useMutation({ mutationFn: () => { const form = new FormData(); form.append('file', file!); return replaceDocument(doc.id, form, e => setProgress(Math.round((e.loaded / (e.total || 1)) * 100))) }, onSuccess: () => { toast.success(`Update started (v${Number(doc.version) + 1})`); onDone(); onClose() }, onError: e => setError(errorMessage(e)) }); const choose = (f?: File) => { if (!f) return; if (!/\.(pdf|docx|txt|md)$/i.test(f.name)) return setError('Only PDF, DOCX, TXT, and MD files are supported'); if (f.size > MAX) return setError('File or request too large (10 MiB maximum)'); setError(''); setFile(f) }; return <Modal title={`Update ${doc.title}`} onClose={onClose}><p className="mb-4 text-sm text-slate-500">Upload the replacement file. The current version is v{doc.version}; the new version will be v{Number(doc.version) + 1}.</p><div onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); choose(e.dataTransfer.files[0]) }} className="rounded-xl border-2 border-dashed p-6 text-center"><p className="text-sm">{file ? file.name : 'Drag and drop a file here'}</p><label className="mt-3 inline-block cursor-pointer text-sm font-semibold text-blue-600">Choose file<input type="file" accept=".pdf,.docx,.txt,.md" className="hidden" onChange={e => choose(e.target.files?.[0])} /></label></div>{progress > 0 && <progress className="mt-4 w-full" value={progress} max="100" />}{error && <ErrorBanner message={error} />}<div className="mt-5 flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={!file || mutation.isPending} onClick={() => mutation.mutate()}>Update document</Button></div></Modal> }
function DetailModal({ doc, onClose }: { doc: Document; onClose: () => void }) { const detail = useQuery({ queryKey: ['document', doc.id], queryFn: () => getDocument(doc.id) }); const d = detail.data || doc; return <Modal title="Document details" onClose={onClose}>{detail.isLoading ? <Spinner /> : <dl className="grid grid-cols-2 gap-3 text-sm">{Object.entries(d).map(([k, v]) => <div key={k}><dt className="text-xs uppercase text-slate-500">{k}</dt><dd className="break-all">{String(v ?? '—')}</dd></div>)}</dl>}</Modal> }
function ExpiryModal({ doc, onClose, onSave }: { doc: Document; onClose: () => void; onSave: (data: { expires_at: string | null }) => void }) { const [value, setValue] = useState(localDateTime(doc.expires_at)); return <Modal title="Set expiry" onClose={onClose}><label className="block text-sm">Expiry date and time<Input type="datetime-local" value={value} onChange={e => setValue(e.target.value)} /></label><div className="mt-5 flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="ghost" onClick={() => onSave({ expires_at: null })}>Clear expiry</Button><Button onClick={() => onSave({ expires_at: value ? new Date(value).toISOString() : null })}>Save</Button></div></Modal> }

function TopicModal({ doc, onClose, onSave }: {
  doc: Document
  onClose: () => void
  onSave: (topic: Topic | null) => void
}) {
  const [topic, setTopic] = useState<Topic | ''>(doc.topic || '')
  return (
    <Modal title="Change policy topic" onClose={onClose}>
      <label className="flex items-center gap-3 text-sm">
        Policy topic
        <TopicSelect value={topic} onChange={setTopic} emptyLabel="Uncategorized" />
      </label>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button onClick={() => onSave(topic || null)}>Save</Button>
      </div>
    </Modal>
  )
}
