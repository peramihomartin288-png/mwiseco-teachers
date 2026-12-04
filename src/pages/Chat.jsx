import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { teacherApi } from '../services/teacherApi.js'
import './Chat.css'

function initials(name = '') {
  return String(name).trim().split(/\s+/).slice(0, 2).map(part => part[0] || '').join('').toUpperCase() || 'M'
}

function timeLabel(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleTimeString('sw-TZ', { hour: '2-digit', minute: '2-digit' })
}

function Avatar({ name, image, small = false }) {
  return <span className={`chat-avatar ${small ? 'small' : ''}`}>
    {image ? <img src={image} alt="" onError={event => { event.currentTarget.style.display = 'none' }} /> : initials(name)}
  </span>
}

export default function Chat() {
  const { teacher, token } = useOutletContext()
  const [conversations, setConversations] = useState([])
  const [people, setPeople] = useState([])
  const [selected, setSelected] = useState(null)
  const [messages, setMessages] = useState([])
  const [message, setMessage] = useState('')
  const [search, setSearch] = useState('')
  const [showPeople, setShowPeople] = useState(false)
  const [showGroup, setShowGroup] = useState(false)
  const [groupTitle, setGroupTitle] = useState('')
  const [groupDescription, setGroupDescription] = useState('')
  const [groupMembers, setGroupMembers] = useState([])
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const bottomRef = useRef(null)
  const inputRef = useRef(null)

  const loadConversations = useCallback(async () => {
    const result = await teacherApi.chatList(token)
    setConversations(result.conversations || [])
    return result.conversations || []
  }, [token])

  const loadPeople = useCallback(async () => {
    const result = await teacherApi.chatPeople(token)
    setPeople(result.people || [])
  }, [token])

  useEffect(() => {
    let alive = true
    Promise.all([loadConversations(), loadPeople()])
      .catch(err => { if (alive) setError(err.message || 'Imeshindikana kupakia chat.') })
      .finally(() => { if (alive) setLoading(false) })
    const timer = window.setInterval(() => {
      loadConversations().catch(err => console.warn('Chat refresh failed', err))
    }, 6000)
    return () => { alive = false; window.clearInterval(timer) }
  }, [loadConversations, loadPeople])

  const loadMessages = useCallback(async (conversationId, scroll = false) => {
    const result = await teacherApi.chatMessages(token, conversationId, 60)
    setMessages(result.messages || [])
    await teacherApi.markChatRead(token, conversationId)
    if (scroll) window.setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 40)
    loadConversations().catch(() => {})
  }, [token, loadConversations])

  useEffect(() => {
    if (!selected?.id) { setMessages([]); return }
    let alive = true
    const refresh = async () => {
      try {
        const result = await teacherApi.chatMessages(token, selected.id, 60)
        if (!alive) return
        setMessages(result.messages || [])
        await teacherApi.markChatRead(token, selected.id)
      } catch (err) {
        if (alive) setError(err.message || 'Imeshindikana kupakia ujumbe.')
      }
    }
    refresh()
    const timer = window.setInterval(refresh, 4000)
    return () => { alive = false; window.clearInterval(timer) }
  }, [selected?.id, token])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length])

  const filteredConversations = useMemo(() => conversations.filter(item => {
    const haystack = [item.display_title, item.last_message?.body, item.other_person?.subject].join(' ').toLowerCase()
    return haystack.includes(search.toLowerCase())
  }), [conversations, search])

  const filteredPeople = useMemo(() => people.filter(person =>
    [person.full_name, person.subject, person.role].join(' ').toLowerCase().includes(search.toLowerCase())
  ), [people, search])

  async function openDirect(person) {
    setBusy(true)
    setError('')
    try {
      const result = await teacherApi.createDirectChat(token, person.id)
      await loadConversations()
      const found = conversations.find(item => item.id === result.conversationId)
      setSelected(found || {
        id: result.conversationId,
        conversation_type: 'direct',
        display_title: person.full_name,
        display_image: person.image_url,
        other_person: person,
      })
      setShowPeople(false)
    } catch (err) {
      setError(err.message || 'Imeshindikana kuanzisha mazungumzo.')
    } finally { setBusy(false) }
  }

  function toggleMember(id) {
    setGroupMembers(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id])
  }

  async function createGroup(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const result = await teacherApi.createChatGroup(token, groupTitle, groupDescription, groupMembers)
      await loadConversations()
      setSelected({ id: result.conversationId, conversation_type: 'group', display_title: groupTitle, participant_count: groupMembers.length + 1 })
      setShowGroup(false)
      setShowPeople(false)
      setGroupTitle('')
      setGroupDescription('')
      setGroupMembers([])
    } catch (err) {
      setError(err.message || 'Imeshindikana kuunda kundi.')
    } finally { setBusy(false) }
  }

  async function sendMessage(event) {
    event.preventDefault()
    const value = message.trim()
    if (!value || !selected?.id || busy) return
    setBusy(true)
    setError('')
    try {
      const result = await teacherApi.sendChatMessage(token, selected.id, value)
      setMessages(current => [...current, result.message])
      setMessage('')
      await loadConversations()
      inputRef.current?.focus()
    } catch (err) {
      setError(err.message || 'Ujumbe haukutumwa. Jaribu tena.')
    } finally { setBusy(false) }
  }

  return <section className="chat-page">
    <header className="chat-page-heading">
      <div>
        <span className="chat-eyebrow">MWISECO • STAFF COMMUNITY</span>
        <h1>Teachers Chat</h1>
        <p>Mawasiliano, ushirikiano na majadiliano ya kitaaluma ya walimu.</p>
      </div>
      <button className="chat-new-button" onClick={() => { setShowPeople(value => !value); setShowGroup(false) }}>
        <span>＋</span> Ujumbe mpya
      </button>
    </header>

    {error && <div className="chat-error" role="alert">{error}<button onClick={() => setError('')} aria-label="Funga">×</button></div>}

    <div className={`chat-workspace ${selected ? 'has-selection' : ''}`}>
      <aside className={`chat-inbox ${selected ? 'mobile-hidden' : ''}`}>
        <div className="chat-inbox-top">
          <div className="chat-inbox-title"><strong>Ujumbe</strong><span>{conversations.length}</span></div>
          <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Tafuta mazungumzo au mwalimu..." aria-label="Tafuta chat" />
          <div className="chat-inbox-actions">
            <button className={showPeople ? 'active' : ''} onClick={() => { setShowPeople(value => !value); setShowGroup(false) }}>＋ Chat mpya</button>
            <button onClick={() => { setShowGroup(true); setShowPeople(false) }}>＋ Kundi</button>
          </div>
        </div>

        {showGroup ? <form className="chat-group-form" onSubmit={createGroup}>
          <h3>Unda kundi la walimu</h3>
          <input value={groupTitle} onChange={event => setGroupTitle(event.target.value)} maxLength={80} placeholder="Jina la kundi" required />
          <textarea value={groupDescription} onChange={event => setGroupDescription(event.target.value)} maxLength={500} placeholder="Maelezo ya kundi (si lazima)" rows={2} />
          <strong>Chagua wanachama</strong>
          <div className="chat-member-picker">
            {people.map(person => <label key={person.id}><input type="checkbox" checked={groupMembers.includes(person.id)} onChange={() => toggleMember(person.id)} /><span>{person.full_name}</span></label>)}
          </div>
          <button disabled={busy || groupTitle.trim().length < 2 || groupMembers.length < 1}>{busy ? 'Inaunda…' : 'Unda kundi'}</button>
          <button type="button" className="chat-cancel" onClick={() => setShowGroup(false)}>Ghairi</button>
        </form> : showPeople ? <div className="chat-people-list">
          <div className="chat-list-label">Walimu wa shule</div>
          {filteredPeople.map(person => <button className="chat-person-row" key={person.id} onClick={() => openDirect(person)} disabled={busy}>
            <Avatar name={person.full_name} image={person.image_url} />
            <span className="chat-person-copy"><strong>{person.full_name}</strong><small>{person.subject || person.role || 'Mwalimu'}</small></span>
            <span className="chat-row-arrow">›</span>
          </button>)}
          {!filteredPeople.length && <div className="chat-empty-small">Hakuna mwalimu aliyepatikana.</div>}
        </div> : <div className="chat-conversation-list">
          {loading ? <div className="chat-empty-small">Inapakia mazungumzo…</div> : filteredConversations.map(item => <button key={item.id} className={`chat-conversation-row ${selected?.id === item.id ? 'selected' : ''}`} onClick={() => { setSelected(item); setShowPeople(false); setShowGroup(false) }}>
            <Avatar name={item.display_title} image={item.display_image} />
            <span className="chat-conversation-copy">
              <span className="chat-row-title"><strong>{item.display_title}</strong><time>{timeLabel(item.last_message?.created_at || item.last_message_at)}</time></span>
              <span className="chat-row-preview">{item.last_message?.body || (item.conversation_type === 'group' ? 'Kundi limeundwa' : 'Anza mazungumzo')}</span>
            </span>
            {item.unread_count > 0 && <span className="chat-unread">{item.unread_count > 99 ? '99+' : item.unread_count}</span>}
          </button>)}
          {!loading && !filteredConversations.length && <div className="chat-empty-small">Bado hakuna mazungumzo. Anzisha chat mpya na mwalimu mwenzako.</div>}
        </div>}
      </aside>

      <main className={`chat-thread ${selected ? 'mobile-visible' : ''}`}>
        {selected ? <>
          <header className="chat-thread-header">
            <button className="chat-back" onClick={() => setSelected(null)} aria-label="Rudi kwenye mazungumzo">‹</button>
            <Avatar name={selected.display_title} image={selected.display_image} small />
            <div><strong>{selected.display_title}</strong><small>{selected.conversation_type === 'group' ? `Kundi la walimu • ${selected.participant_count || '—'} wanachama` : (selected.other_person?.subject || 'Mazungumzo binafsi')}</small></div>
          </header>
          <div className="chat-thread-body">
            <div className="chat-privacy-note"><span>🔒</span> Mazungumzo haya ni kwa washiriki wa chat hii pekee.</div>
            {messages.map(item => {
              const own = item.sender_profile_id === teacher?.id
              return <article key={item.id} className={`chat-bubble-wrap ${own ? 'own' : 'other'}`}>
                <div className="chat-bubble">
                  {!own && selected.conversation_type === 'group' && <strong className="chat-sender-name">{item.sender_name || "Mwalimu"}</strong>}
                  <p>{item.body}</p>
                  <time>{timeLabel(item.created_at)}{item.edited_at ? ' • imehaririwa' : ''}</time>
                </div>
              </article>
            })}
            <div ref={bottomRef} />
          </div>
          <form className="chat-composer" onSubmit={sendMessage}>
            <textarea ref={inputRef} value={message} onChange={event => setMessage(event.target.value)} maxLength={4000} rows={1} placeholder="Andika ujumbe..." onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); sendMessage(event) } }} />
            <button type="submit" disabled={busy || !message.trim()} aria-label="Tuma ujumbe">➤</button>
          </form>
          <div className="chat-composer-hint">Enter kutuma • Shift + Enter kwenda mstari mpya</div>
        </> : <div className="chat-welcome">
          <div className="chat-welcome-icon">✉</div>
          <h2>Karibu Teachers Chat</h2>
          <p>Chagua mazungumzo au anzisha mazungumzo mapya na mwalimu mwenzako.</p>
          <button onClick={() => setShowPeople(true)}>Anza mazungumzo</button>
        </div>}
      </main>
    </div>
    <footer className="chat-footer-note">Tumia jukwaa hili kwa mawasiliano yenye heshima na ushirikiano wa kitaaluma.</footer>
  </section>
}
