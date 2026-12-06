import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDownRight, ArrowRight, ArrowUpRight, CalendarDays, Check, ChevronDown, CircleAlert, Clock3, Compass, Flame, LayoutDashboard, LoaderCircle, MapPin, Search, Shield, Ticket, Users, X } from 'lucide-react';

const API = 'https://campus-34m4.onrender.com';
const DEFAULT_USER = '7f3a9c12-4b8e-41d0-9a11-0012a4b89c12';
const imageSets = ['art', 'blue', 'sunset', 'green', 'lavender', 'coral'];

async function api(path, options = {}) {
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || `Request failed (${response.status})`);
  return body;
}

function eventId(event) { return event?.id ?? event?.event_id ?? ''; }
function titleOf(event) { return event?.title || event?.name || 'Untitled campus event'; }
function statusOf(event, count) {
  if (String(event?.status || '').toUpperCase() === 'CANCELLED') return 'CANCELLED';
  if (String(event?.status || '').toUpperCase() === 'FULL' || (event?.capacity != null && count >= Number(event.capacity))) return 'FULL';
  return String(event?.status || 'OPEN').toUpperCase();
}
function shortId(value = '') { return value ? `${value.slice(0, 8)}…${value.slice(-4)}` : 'Not provided'; }
function formatDate(value) {
  if (!value) return 'Date to be announced';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' }).format(date);
}
function getNestedEvent(registration) { return registration?.events || registration?.event || null; }

function App() {
  const [view, setView] = useState('discover');
  const [events, setEvents] = useState([]);
  const [counts, setCounts] = useState({});
  const [registrations, setRegistrations] = useState([]);
  const [userId, setUserId] = useState(() => localStorage.getItem('unipulse-user-id') || DEFAULT_USER);
  const [organizerId, setOrganizerId] = useState(() => localStorage.getItem('unipulse-organizer-id') || '');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('ALL');
  const [selected, setSelected] = useState(null);
  const [roster, setRoster] = useState([]);
  const [rosterEvent, setRosterEvent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState('');

  const loadEvents = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true); else setLoading(true);
    setError('');
    try {
      const rows = await api('/api/events');
      const safeRows = Array.isArray(rows) ? rows : [];
      setEvents(safeRows);
      const pairs = await Promise.all(safeRows.map(async (event) => {
        try {
          const people = await api(`/api/events/${encodeURIComponent(eventId(event))}/registrations`);
          return [eventId(event), Array.isArray(people) ? people.length : 0];
        } catch { return [eventId(event), null]; }
      }));
      setCounts(Object.fromEntries(pairs));
    } catch (err) { setError(err.message || 'Could not reach the events service.'); }
    finally { setLoading(false); setRefreshing(false); }
  }, []);

  const loadMine = useCallback(async (id = userId) => {
    if (!id.trim()) { setRegistrations([]); return; }
    try {
      const rows = await api(`/api/me/registrations?user_id=${encodeURIComponent(id.trim())}`);
      setRegistrations(Array.isArray(rows) ? rows : []);
    } catch (err) { setNotice({ kind: 'error', title: 'Could not load your registrations', body: err.message }); }
  }, [userId]);

  useEffect(() => { loadEvents(); }, [loadEvents]);
  useEffect(() => { localStorage.setItem('unipulse-user-id', userId); }, [userId]);
  useEffect(() => { localStorage.setItem('unipulse-organizer-id', organizerId); }, [organizerId]);
  useEffect(() => {
    const timer = window.setTimeout(() => loadMine(userId), 350);
    return () => window.clearTimeout(timer);
  }, [loadMine, userId]);

  const registeredEventIds = useMemo(() => new Set(registrations.map((r) => r.event_id || r.events?.id || r.event?.id).filter(Boolean)), [registrations]);
  const filteredEvents = useMemo(() => events.filter((event) => {
    const count = counts[eventId(event)];
    const state = statusOf(event, count);
    const matchesFilter = filter === 'ALL' || (filter === 'OPEN' && state !== 'FULL' && state !== 'CANCELLED') || (filter === 'FULL' && state === 'FULL') || (filter === 'MINE' && registeredEventIds.has(eventId(event)));
    const query = search.toLowerCase().trim();
    const matchesSearch = !query || `${titleOf(event)} ${event.description || ''} ${event.location || ''}`.toLowerCase().includes(query);
    return matchesFilter && matchesSearch;
  }), [events, counts, filter, search, registeredEventIds]);

  async function reserve(event) {
    const id = eventId(event);
    if (!userId.trim()) { setNotice({ kind: 'error', title: 'Add a user ID first', body: 'Enter the user ID you want to use for this registration.' }); return; }
    setBusyId(id);
    try {
      await api('/api/registrations', { method: 'POST', body: JSON.stringify({ user_id: userId.trim(), event_id: id }) });
      setNotice({ kind: 'success', title: 'Seat reserved', body: `You’re registered for ${titleOf(event)}.` });
      await Promise.all([loadMine(), loadEvents(true)]);
      if (selected && eventId(selected) === id) setSelected({ ...selected, ...event });
    } catch (err) {
      const conflict = /already registered|full|capacity/i.test(err.message);
      setNotice({ kind: conflict ? 'warning' : 'error', title: conflict ? 'Registration not available' : 'Registration failed', body: err.message });
    } finally { setBusyId(''); }
  }

  async function showDetails(event) {
    setSelected(event); setError('');
    try { setSelected(await api(`/api/events/${encodeURIComponent(eventId(event))}`)); }
    catch (err) { setNotice({ kind: 'error', title: 'Could not load event details', body: err.message }); }
  }

  async function showRoster(event) {
    setRosterEvent(event); setRoster([]); setError('');
    try {
      const rows = await api(`/api/events/${encodeURIComponent(eventId(event))}/registrations`);
      setRoster(Array.isArray(rows) ? rows : []);
    } catch (err) { setNotice({ kind: 'error', title: 'Could not load attendee list', body: err.message }); }
  }

  const mine = events.filter((event) => organizerId.trim() && event.organizer_id === organizerId.trim());
  const totalCapacity = events.reduce((sum, event) => sum + (Number(event.capacity) || 0), 0);
  const knownRegistrations = Object.values(counts).filter(Number.isFinite).reduce((sum, count) => sum + count, 0);
  const visibleCounts = Object.values(counts).filter(Number.isFinite).length;
  const fillRate = totalCapacity ? Math.round(knownRegistrations / totalCapacity * 100) : 0;

  return <div className="app-shell">
    <header className="topbar">
      <a className="brand" href="#home" onClick={(e) => { e.preventDefault(); setView('discover'); }}><span className="brand-mark"><span>u</span><i /></span><span>UniPulse</span></a>
      <nav className="main-nav" aria-label="Main navigation">
        <button className={view === 'discover' ? 'nav-link active' : 'nav-link'} onClick={() => setView('discover')}><Compass size={16} /> Discover</button>
        <button className={view === 'organizer' ? 'nav-link active' : 'nav-link'} onClick={() => setView('organizer')}><Ticket size={16} /> Organizer studio</button>
        <button className={view === 'reports' ? 'nav-link active' : 'nav-link'} onClick={() => setView('reports')}><LayoutDashboard size={16} /> Reports</button>
      </nav>
      <div className="identity-box"><span className="online-dot" /><label htmlFor="user-id">Working as</label><input id="user-id" value={userId} onChange={(e) => setUserId(e.target.value)} onBlur={() => loadMine()} aria-label="User ID for registrations" placeholder="Paste a user ID" /><ChevronDown size={15} /></div>
    </header>

    <main className="page-wrap">
      {notice && <div className={`notice ${notice.kind}`} role="status"><span className="notice-icon">{notice.kind === 'success' ? <Check size={18} /> : <CircleAlert size={18} />}</span><div><b>{notice.title}</b><p>{notice.body}</p></div><button aria-label="Dismiss notification" onClick={() => setNotice(null)}><X size={17} /></button></div>}
      {error && <div className="error-banner"><CircleAlert size={18} /><div><b>Events service is unavailable</b><p>{error}. Check back in a moment.</p></div><button className="text-button" onClick={() => loadEvents(true)}>Try again</button></div>}

      {view === 'discover' && <>
        <section className="welcome-row"><div><div className="eyebrow"><span className="eyebrow-dot" /> YOUR CAMPUS, IN MOTION</div><h1>Find your <em>people.</em><br />Make your next story.</h1><p className="lead">The best parts of campus happen when you show up. Find the rooms, ideas, and people worth meeting.</p><button className="button-primary" onClick={() => document.getElementById('event-list')?.scrollIntoView({ behavior: 'smooth' })}>Explore what’s on <ArrowRight size={17} /></button><div className="welcome-stats"><span><b>{events.length || '—'}</b> events listed</span><span className="stat-divider" /><span><b>{registrations.length || '0'}</b> saved for you</span></div></div><div className="hero-art"><div className="art-grid" /><div className="hero-sun" /><div className="hero-orbit orbit-one" /><div className="hero-orbit orbit-two" /><div className="hero-sticker"><Flame size={15} fill="currentColor" /> GOOD THINGS HAPPEN HERE</div><div className="hero-note note-top">Meet someone<br /><b>new today ↗</b></div><div className="hero-note note-bottom"><span>THIS WEEK</span><b>Make it count.</b></div><div className="hero-number">01</div></div></section>

        <section className="spotlight-row"><div className="section-heading"><div><div className="eyebrow">A GOOD PLACE TO START</div><h2>On everyone’s radar</h2></div><button className="quiet-link" onClick={() => { setFilter('ALL'); document.getElementById('event-list')?.scrollIntoView({ behavior: 'smooth' }); }}>See all events <ArrowUpRight size={15} /></button></div>
          {loading ? <div className="loading-panel"><LoaderCircle className="spin" /> Loading campus events…</div> : events.length ? <Featured event={events[0]} count={counts[eventId(events[0])]} registered={registeredEventIds.has(eventId(events[0]))} onDetails={showDetails} onReserve={reserve} busy={busyId === eventId(events[0])} /> : <EmptyPanel title="The calendar is quiet" text="There aren’t any events to show yet." />}
        </section>

        <section className="event-section" id="event-list"><div className="section-heading"><div><div className="eyebrow">YOUR NEXT YES IS HERE</div><h2>Explore campus events</h2></div><div className="event-total">{filteredEvents.length} {filteredEvents.length === 1 ? 'event' : 'events'}</div></div>
          <div className="filters-row"><div className="filter-pills">{[['ALL','Everything'],['OPEN','Open seats'],['FULL','At capacity'],['MINE','My registrations']].map(([key,label]) => <button key={key} className={filter === key ? 'filter-pill selected' : 'filter-pill'} onClick={() => { setFilter(key); if (key === 'MINE') loadMine(); }}>{label}{key === 'MINE' && registrations.length > 0 && <span className="pill-count">{registrations.length}</span>}</button>)}</div><label className="search-box"><Search size={17} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search events" /></label></div>
          {loading ? <div className="loading-panel"><LoaderCircle className="spin" /> Finding your next thing…</div> : filteredEvents.length ? <div className="event-grid">{filteredEvents.map((event,index) => <EventCard key={eventId(event)} event={event} count={counts[eventId(event)]} tone={imageSets[index % imageSets.length]} registered={registeredEventIds.has(eventId(event))} busy={busyId === eventId(event)} onDetails={showDetails} onReserve={reserve} />)}</div> : <EmptyPanel title="Nothing on this filter" text="Try another category or clear your search." />}
        </section>

        <section className="my-row"><div className="my-copy"><span className="icon-tile"><CalendarDays size={20} /></span><div><div className="eyebrow">YOUR PLANS</div><h2>My registrations</h2><p>Your upcoming moments, all in one place.</p></div></div><button className="button-outline" onClick={() => loadMine()}>Refresh list <ArrowRight size={15} /></button></section>
        <MyRegistrations registrations={registrations} events={events} onOpen={showDetails} />
      </>}

      {view === 'organizer' && <OrganizerView events={mine} organizerId={organizerId} setOrganizerId={setOrganizerId} counts={counts} onRoster={showRoster} onDetails={showDetails} loading={loading} />}
      {view === 'reports' && <Reports events={events} counts={counts} totalCapacity={totalCapacity} knownRegistrations={knownRegistrations} visibleCounts={visibleCounts} fillRate={fillRate} loading={loading} onDetails={showDetails} />}
    </main>

    <footer className="footer"><div className="footer-brand"><span className="brand-mark small"><span>u</span><i /></span><span>UniPulse</span><span className="footer-tag">Campus, connected.</span></div><div className="footer-meta">A community begins with showing up <span>✳</span></div><button className="footer-refresh" onClick={() => loadEvents(true)} disabled={refreshing}>{refreshing ? <LoaderCircle className="spin" size={15} /> : <ArrowDownRight size={15} />} Refresh events</button></footer>

    {selected && <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setSelected(null); }}><section className="detail-modal" role="dialog" aria-modal="true" aria-label={`${titleOf(selected)} details`}><button className="modal-close" onClick={() => setSelected(null)} aria-label="Close details"><X size={20} /></button><div className={`modal-art ${imageSets[Math.abs(String(eventId(selected)).charCodeAt(0) || 0) % imageSets.length]}`}><span className="art-label">CAMPUS EVENT</span><span className="modal-art-title">Be there.<br />Bring a friend.</span></div><div className="modal-content"><div className="event-topline"><span className="eyebrow">EVENT DETAILS</span><StatusBadge state={statusOf(selected, counts[eventId(selected)])} /></div><h2>{titleOf(selected)}</h2><p className="modal-description">{selected.description || 'A chance to learn something, meet someone, and make campus feel a little smaller.'}</p><div className="detail-meta"><span><CalendarDays size={16} />{formatDate(selected.starts_at || selected.start_time || selected.event_date || selected.date)}</span><span><MapPin size={16} />{selected.location || selected.venue || 'Campus location to be announced'}</span><span><Users size={16} />{counts[eventId(selected)] ?? '—'} registered{selected.capacity ? ` · ${selected.capacity} seats` : ''}</span></div><div className="modal-actions"><button className="button-primary" disabled={busyId === eventId(selected) || statusOf(selected, counts[eventId(selected)]) === 'FULL'} onClick={() => reserve(selected)}>{busyId === eventId(selected) ? <LoaderCircle className="spin" size={17} /> : <Ticket size={17} />}{registeredEventIds.has(eventId(selected)) ? 'Reserve another seat' : 'Reserve a seat'}</button><span className="endpoint-caption">GET /api/events/{'{id}'}</span></div></div></section></div>}

    {rosterEvent && <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setRosterEvent(null); }}><section className="roster-modal" role="dialog" aria-modal="true" aria-label="Attendee roster"><header className="roster-head"><div><div className="eyebrow">EVENT ROSTER</div><h2>{titleOf(rosterEvent)}</h2><span className="endpoint-caption">GET /api/events/{'{id}'}/registrations</span></div><button className="modal-close static" onClick={() => setRosterEvent(null)} aria-label="Close roster"><X size={20} /></button></header>{roster.length ? <div className="roster-list">{roster.map((person,index) => <div className="roster-person" key={person.id || person.user_id || index}><span className="avatar">{(person.users?.email || person.email || person.user_id || 'G').slice(0,1).toUpperCase()}</span><span><b>{person.users?.email || person.email || `Guest ${index + 1}`}</b><small>Registered attendee</small></span><Check size={16} className="roster-check" /></div>)}</div> : <EmptyPanel title="No attendee details" text="No registrations were returned for this event." />}</section></div>}
  </div>;
}

function StatusBadge({ state }) { return <span className={`status-badge ${state === 'FULL' ? 'full' : state === 'CANCELLED' ? 'cancelled' : 'open'}`}><i />{state}</span>; }
function Featured({ event, count, registered, onDetails, onReserve, busy }) {
  const capacity = Number(event.capacity) || 0; const used = Number.isFinite(count) ? count : 0; const percent = capacity ? Math.min(100, Math.round(used / capacity * 100)) : 0;
  return <article className="featured-card"><div className="featured-art"><div className="feature-scribble">MAKE<br />SOMETHING<br /><em>HAPPEN</em></div><div className="feature-circle" /><span className="featured-tag"><Flame size={14} /> CAMPUS PICK</span><span className="feature-index">01 / THIS WEEK</span></div><div className="featured-info"><div className="event-topline"><span className="eyebrow">FEATURED EVENT</span><StatusBadge state={statusOf(event,count)} /></div><h3>{titleOf(event)}</h3><p>{event.description || 'A campus gathering worth putting on your calendar. Come curious, leave with a story.'}</p><div className="capacity-row"><span>{Number.isFinite(count) ? `${used} registered` : 'Registration count unavailable'}</span><span>{capacity ? `${capacity} seats` : 'Capacity open'}</span></div><div className="capacity-bar"><span style={{ width: `${percent}%` }} /></div><div className="featured-bottom"><span className="date-meta"><CalendarDays size={15} />{formatDate(event.starts_at || event.start_time || event.event_date || event.date)}</span><div className="button-pair"><button className="button-outline" onClick={() => onDetails(event)}>Details</button><button className="button-primary compact" onClick={() => onReserve(event)} disabled={busy || statusOf(event,count) === 'FULL'}>{busy ? <LoaderCircle className="spin" size={15} /> : registered ? <Check size={15} /> : <Ticket size={15} />}{registered ? 'Registered' : 'Join in'}</button></div></div></div></article>;
}
function EventCard({ event, count, tone, registered, busy, onDetails, onReserve }) {
  const state = statusOf(event,count); const capacity = Number(event.capacity) || 0;
  return <article className="event-card"><button className={`card-art ${tone}`} onClick={() => onDetails(event)} aria-label={`View ${titleOf(event)}`}><span className="art-label">UNI PULSE · {String(event.category || 'CAMPUS').toUpperCase()}</span><span className="card-art-symbol">{tone === 'green' ? '✳' : tone === 'lavender' ? '◌' : tone === 'sunset' ? '✺' : '↗'}</span><span className="card-art-footer">SHOW UP / STAND OUT</span></button><div className="event-card-body"><div className="event-topline"><span className="event-id">{shortId(eventId(event))}</span><StatusBadge state={state} /></div><button className="title-button" onClick={() => onDetails(event)}><h3>{titleOf(event)}</h3></button><p className="card-description">{event.description || 'Find a new perspective, meet your campus community, and make the day yours.'}</p><div className="card-meta"><span><CalendarDays size={14} />{formatDate(event.starts_at || event.start_time || event.event_date || event.date)}</span><span><Users size={14} />{Number.isFinite(count) ? count : '—'}{capacity ? ` / ${capacity}` : ''}</span></div><div className="card-actions"><button className="quiet-link" onClick={() => onDetails(event)}>Event details <ArrowUpRight size={15} /></button><button className={registered ? 'mini-button done' : 'mini-button'} onClick={() => onReserve(event)} disabled={busy || state === 'FULL'}>{busy ? <LoaderCircle className="spin" size={15} /> : registered ? <Check size={15} /> : <ArrowRight size={15} />}{registered ? 'Joined' : state === 'FULL' ? 'Full' : 'Reserve'}</button></div></div></article>;
}
function MyRegistrations({ registrations, events, onOpen }) {
  if (!registrations.length) return <div className="registrations-empty"><span className="empty-ticket"><Ticket size={21} /></span><div><b>Your plans are waiting</b><p>Reserve a spot at an event and it’ll appear right here.</p></div><span className="endpoint-caption">GET /api/me/registrations?user_id=…</span></div>;
  return <div className="registration-list">{registrations.map((registration,index) => { const item = getNestedEvent(registration) || events.find((event) => eventId(event) === registration.event_id) || { id: registration.event_id, title: 'Campus event' }; return <button className="registration-item" key={registration.id || `${registration.event_id}-${index}`} onClick={() => onOpen(item)}><span className={`registration-date ${imageSets[index % imageSets.length]}`}><CalendarDays size={18} /></span><span className="registration-title"><b>{titleOf(item)}</b><small>{formatDate(item.starts_at || item.start_time || item.event_date || item.date)}</small></span><span className="registration-state">RESERVED <Check size={14} /></span><ArrowUpRight size={17} className="registration-arrow" /></button>; })}</div>;
}
function EmptyPanel({ title, text }) { return <div className="empty-panel"><span className="empty-mark">✳</span><h3>{title}</h3><p>{text}</p></div>; }

function OrganizerView({ events, organizerId, setOrganizerId, counts, onRoster, onDetails, loading }) {
  return <section className="subpage"><div className="subpage-head"><div><div className="eyebrow">MAKE IT HAPPEN</div><h1>Organizer <em>studio</em></h1><p>See your events and the people who signed up.</p></div><span className="view-chip"><Users size={15} /> ORGANIZER VIEW</span></div><div className="id-callout"><span className="icon-tile"><Users size={20} /></span><div className="callout-copy"><b>Filter by organizer ID</b><p>Use your organizer record ID to find your events. No account or sign-in needed here.</p></div><label className="organizer-input"><span>Organizer ID</span><input value={organizerId} onChange={(e) => setOrganizerId(e.target.value)} placeholder="Paste organizer UUID" /></label></div><div className="section-heading table-heading"><div><div className="eyebrow">YOUR CORNER OF CAMPUS</div><h2>Events owned by you</h2></div><span className="event-total">{events.length} {events.length === 1 ? 'event' : 'events'}</span></div>{loading ? <div className="loading-panel"><LoaderCircle className="spin" /> Loading events…</div> : organizerId ? events.length ? <div className="owned-list">{events.map((event,index) => <article className="owned-card" key={eventId(event)}><div className={`owned-art ${imageSets[index % imageSets.length]}`}><CalendarDays size={24} /><span>{String(index + 1).padStart(2,'0')}</span></div><div className="owned-main"><div className="event-topline"><StatusBadge state={statusOf(event,counts[eventId(event)])} /><span className="event-id">{shortId(eventId(event))}</span></div><button className="title-button" onClick={() => onDetails(event)}><h3>{titleOf(event)}</h3></button><p>{Number.isFinite(counts[eventId(event)]) ? `${counts[eventId(event)]} registered` : 'Registration count unavailable'}{event.capacity ? ` · ${event.capacity} seats` : ''}</p><div className="capacity-bar"><span style={{ width: `${event.capacity ? Math.min(100,(counts[eventId(event)] || 0)/event.capacity*100) : 0}%` }} /></div></div><button className="button-outline" onClick={() => onRoster(event)}><Users size={15} /> Attendee list <ArrowUpRight size={14} /></button></article>)}</div> : <EmptyPanel title="No events found for this ID" text="Check the organizer ID and try again." /> : <EmptyPanel title="Start with your organizer ID" text="Enter the UUID linked to the events you manage." />}<p className="endpoint-caption page-endpoint">Events are loaded from GET /api/events · attendee lists use GET /api/events/{'{id}'}/registrations</p></section>;
}

function Reports({ events, counts, totalCapacity, knownRegistrations, visibleCounts, fillRate, loading, onDetails }) {
  return <section className="subpage"><div className="subpage-head"><div><div className="eyebrow">THE CAMPUS PICTURE</div><h1>Platform <em>reports</em></h1><p>A live look at event activity and available seats.</p></div><span className="view-chip"><Shield size={15} /> CAMPUS OVERVIEW</span></div><div className="report-grid"><Metric icon={<CalendarDays size={19} />} label="Total events" value={loading ? '—' : events.length} note="From the events list" tone="orange" /><Metric icon={<Users size={19} />} label="Registrations" value={loading || !visibleCounts ? '—' : knownRegistrations} note="Attendee lists returned" tone="blue" /><Metric icon={<ArrowUpRight size={19} />} label="Average fill rate" value={loading || !totalCapacity ? '—' : `${fillRate}%`} note={totalCapacity ? `Across ${totalCapacity} total seats` : 'Capacity not provided'} tone="green" /><Metric icon={<Ticket size={19} />} label="Seats available" value={loading || !totalCapacity ? '—' : Math.max(0,totalCapacity-knownRegistrations)} note="Based on reported capacity" tone="lavender" /></div><div className="section-heading table-heading"><div><div className="eyebrow">LIVE FROM YOUR API</div><h2>Event capacity & registration</h2></div><span className="endpoint-caption">GET /api/events + attendee lists</span></div>{loading ? <div className="loading-panel"><LoaderCircle className="spin" /> Updating campus reports…</div> : <div className="report-table-wrap"><table className="report-table"><thead><tr><th>Event</th><th>Organizer</th><th>Registered / capacity</th><th>Fill</th><th>Status</th><th></th></tr></thead><tbody>{events.map((event) => { const count=counts[eventId(event)]; const capacity=Number(event.capacity)||0; const percent=capacity&&Number.isFinite(count)?Math.min(100,Math.round(count/capacity*100)):0; return <tr key={eventId(event)}><td><button className="table-title" onClick={() => onDetails(event)}>{titleOf(event)}</button><small>{shortId(eventId(event))}</small></td><td><span className="event-id">{shortId(event.organizer_id || '')}</span></td><td>{Number.isFinite(count) ? count : '—'} / {capacity || '—'}</td><td><div className="table-fill"><span><i style={{width:`${percent}%`}} /></span><small>{capacity ? `${percent}%` : '—'}</small></div></td><td><StatusBadge state={statusOf(event,count)} /></td><td><button className="icon-button" onClick={() => onDetails(event)} aria-label="View event"><ArrowUpRight size={16} /></button></td></tr>; })}</tbody></table>{!events.length && <EmptyPanel title="No events to report" text="When the API returns events, they’ll appear here." />}</div>}<p className="endpoint-caption page-endpoint">Each capacity count is fetched from GET /api/events/{'{id}'}/registrations. Counts that could not be loaded are shown as unavailable.</p></section>;
}
function Metric({icon,label,value,note,tone}) { return <article className="metric-card"><div className={`metric-icon ${tone}`}>{icon}</div><span className="metric-label">{label}</span><strong>{value}</strong><small>{note}</small><span className={`metric-corner ${tone}`}><ArrowUpRight size={18} /></span></article>; }

export default App;
