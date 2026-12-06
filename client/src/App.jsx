import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import {
  Activity, Bot, Braces, Check, ChevronDown, Clock3, Code2, Copy, Cpu,
  FileCode2, GitBranch, History, Lightbulb, LoaderCircle, LogOut, Menu,
  PanelLeftClose, Play, Plus, Radio, RotateCcw, Save, Share2, Sparkles,
  Terminal, Users, WandSparkles, X, Zap
} from 'lucide-react';

const languageMeta = {
  python: { label: 'Python', extension: 'py', color: '#66e3c4' },
  cpp: { label: 'C++', extension: 'cpp', color: '#7aa2ff' },
  java: { label: 'Java', extension: 'java', color: '#ffb86b' }
};

const api = async (path, options = {}) => {
  const response = await fetch(path, { headers: { 'content-type': 'application/json', ...options.headers }, ...options });
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
};

const initials = (name = '?') => name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
const formatTime = (date) => new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(new Date(date));

function Brand({ compact = false }) {
  return <div className="brand"><div className="brand-mark"><Braces size={compact ? 17 : 20} /></div>{!compact && <span>Code<span>Collab</span></span>}</div>;
}

function Toast({ message, tone = 'success', onDone }) {
  useEffect(() => { const timer = setTimeout(onDone, 2600); return () => clearTimeout(timer); }, [onDone]);
  return <div className={`toast ${tone}`}><Check size={15} />{message}</div>;
}

function Landing({ onEnter, initialRoomCode = '' }) {
  const [name, setName] = useState(localStorage.getItem('codecollab:name') || '');
  const [roomCode, setRoomCode] = useState(initialRoomCode);
  const [loading, setLoading] = useState('');
  const [error, setError] = useState('');

  const remember = () => {
    const safeName = name.trim() || 'Guest Coder';
    localStorage.setItem('codecollab:name', safeName);
    return safeName;
  };

  const createRoom = async () => {
    setLoading('create'); setError('');
    try {
      const { room } = await api('/api/rooms', { method: 'POST', body: JSON.stringify({ name: 'Weekend build', language: 'python' }) });
      onEnter(room.roomId, remember());
    } catch (err) { setError(err.message); } finally { setLoading(''); }
  };

  const joinRoom = async (event) => {
    event.preventDefault();
    if (!roomCode.trim()) return setError('Enter a room code to join.');
    setLoading('join'); setError('');
    try {
      await api(`/api/rooms/${encodeURIComponent(roomCode.trim())}`);
      onEnter(roomCode.trim(), remember());
    } catch (err) { setError(err.message); } finally { setLoading(''); }
  };

  return <main className="landing">
    <nav className="landing-nav"><Brand /><div className="nav-note"><Radio size={13} /> Open source starter</div></nav>
    <section className="hero">
      <div className="eyebrow"><Sparkles size={14} /> Collaborative coding, reimagined</div>
      <h1>Build together.<br /><span>Debug smarter.</span></h1>
      <p className="hero-copy">A focused workspace for real-time pair programming, instant multi-language execution, and intelligent code analysis.</p>
      <div className="entry-card">
        <label>Your display name</label>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Aisha" maxLength={40} />
        <div className="entry-actions">
          <button className="primary large" onClick={createRoom} disabled={!!loading}>
            {loading === 'create' ? <LoaderCircle className="spin" size={18} /> : <Plus size={18} />} Create a room
          </button>
          <span className="or">or</span>
          <form onSubmit={joinRoom} className="join-form">
            <input value={roomCode} onChange={(e) => setRoomCode(e.target.value)} placeholder="Room code" aria-label="Room code" />
            <button className="secondary" disabled={!!loading}>{loading === 'join' ? <LoaderCircle className="spin" size={17} /> : 'Join'}</button>
          </form>
        </div>
        {error && <p className="form-error">{error}</p>}
      </div>
      <div className="feature-row">
        <div><span className="feature-icon green"><Zap size={18} /></span><strong>Live collaboration</strong><small>Changes and cursors sync instantly</small></div>
        <div><span className="feature-icon blue"><Terminal size={18} /></span><strong>Run three languages</strong><small>Python, C++17, and Java</small></div>
        <div><span className="feature-icon purple"><Bot size={18} /></span><strong>Smart debugger</strong><small>Actionable, line-level explanations</small></div>
      </div>
    </section>
    <div className="hero-glow glow-one" /><div className="hero-glow glow-two" />
    <footer className="landing-footer"><span>React + Socket.IO + Python + MongoDB</span><span>Designed for engineers who build together.</span></footer>
  </main>;
}

function AvatarStack({ participants, ownId }) {
  const shown = participants.slice(0, 4);
  return <div className="avatar-stack">
    {shown.map((person) => <div className={`avatar ${person.id === ownId ? 'own' : ''}`} style={{ '--avatar': person.color }} key={person.id} title={`${person.name}${person.id === ownId ? ' (you)' : ''}`}>{initials(person.name)}</div>)}
    {participants.length > 4 && <div className="avatar more">+{participants.length - 4}</div>}
  </div>;
}

function Sidebar({ room, participants, ownId, snapshots, onSnapshot, onRestore, collapsed, onToggle }) {
  if (collapsed) return <aside className="sidebar collapsed">
    <button className="icon-button" onClick={onToggle} title="Open sidebar"><Menu size={18} /></button>
    <div className="rail-icon active"><FileCode2 size={18} /></div><div className="rail-icon"><Users size={18} /></div><div className="rail-icon"><History size={18} /></div>
  </aside>;
  return <aside className="sidebar">
    <div className="side-head"><span>Workspace</span><button className="icon-button" onClick={onToggle} title="Collapse sidebar"><PanelLeftClose size={16} /></button></div>
    <section className="side-section files">
      <div className="section-title"><span>Files</span><Plus size={14} /></div>
      <button className="file active"><FileCode2 size={15} style={{ color: languageMeta[room.language]?.color }} /><span>main.{languageMeta[room.language]?.extension}</span><i>●</i></button>
    </section>
    <section className="side-section people">
      <div className="section-title"><span>People</span><em>{participants.length}</em></div>
      <div className="people-list">
        {participants.map((person) => <div className="person" key={person.id}>
          <div className="avatar small" style={{ '--avatar': person.color }}>{initials(person.name)}</div>
          <span><strong>{person.name}{person.id === ownId && ' (you)'}</strong><small>Ln {person.line || 1}, Col {person.column || 1}</small></span>
          <i className="online-dot" />
        </div>)}
      </div>
    </section>
    <section className="side-section snapshots">
      <div className="section-title"><span>Snapshots</span><button onClick={onSnapshot} title="Save snapshot"><Save size={14} /></button></div>
      <div className="snapshot-list">
        {snapshots.length === 0 && <div className="empty-small"><Clock3 size={18} /><span>No snapshots yet</span></div>}
        {snapshots.slice(0, 5).map((snapshot) => <button className="snapshot" key={snapshot.snapshotId} onClick={() => onRestore(snapshot)}>
          <History size={13} /><span><strong>{snapshot.label}</strong><small>{snapshot.author} · {formatTime(snapshot.createdAt)}</small></span><RotateCcw size={12} />
        </button>)}
      </div>
    </section>
    <div className="side-footer"><GitBranch size={13} /> main <span>Synced</span></div>
  </aside>;
}

function CodeArea({ code, setCode, participants, ownId, onCursor, onChange, language }) {
  const lineRef = useRef(null);
  const textRef = useRef(null);
  const [scrollTop, setScrollTop] = useState(0);
  const lineCount = Math.max(code.split('\n').length, 1);

  const updateCursor = () => {
    const input = textRef.current;
    if (!input) return;
    const before = input.value.slice(0, input.selectionStart);
    const pieces = before.split('\n');
    onCursor(pieces.length, pieces.at(-1).length + 1);
  };

  const change = (event) => { setCode(event.target.value); onChange(event.target.value); updateCursor(); };
  const keyDown = (event) => {
    if (event.key !== 'Tab') return;
    event.preventDefault();
    const input = event.currentTarget;
    const next = code.slice(0, input.selectionStart) + '    ' + code.slice(input.selectionEnd);
    const cursor = input.selectionStart + 4;
    setCode(next); onChange(next);
    requestAnimationFrame(() => { input.selectionStart = cursor; input.selectionEnd = cursor; updateCursor(); });
  };

  return <div className={`code-area lang-${language}`}>
    <div className="line-numbers" ref={lineRef}>{Array.from({ length: lineCount }, (_, index) => <span key={index}>{index + 1}</span>)}</div>
    <textarea ref={textRef} value={code} onChange={change} onKeyDown={keyDown} onClick={updateCursor} onKeyUp={updateCursor}
      onScroll={(event) => { setScrollTop(event.currentTarget.scrollTop); if (lineRef.current) lineRef.current.scrollTop = event.currentTarget.scrollTop; }}
      spellCheck="false" aria-label="Collaborative code editor" />
    <div className="remote-cursors" aria-hidden="true">
      {participants.filter((person) => person.id !== ownId).map((person) => {
        const top = ((person.line || 1) - 1) * 24 + 17 - scrollTop;
        if (top < 0 || top > 1000) return null;
        return <span key={person.id} style={{ top, '--cursor': person.color }} title={`${person.name}: line ${person.line}`}><i />{person.name}</span>;
      })}
    </div>
  </div>;
}

function ConsolePanel({ result, running, onClose }) {
  const hasError = result && !result.success;
  return <section className="console-panel">
    <div className="console-head"><div><button className="active">OUTPUT</button><button>PROBLEMS {hasError ? <em>1</em> : ''}</button></div><button className="icon-button" onClick={onClose}><X size={15} /></button></div>
    <div className="console-body">
      {running ? <div className="console-running"><LoaderCircle className="spin" size={16} /> Building and running…</div> : !result ? <span className="muted">Run your code to see its output here.</span> : <>
        {result.stdout && <pre>{result.stdout}</pre>}
        {result.stderr && <pre className="stderr">{result.stderr}</pre>}
        {!result.stdout && !result.stderr && <pre>Program finished with no output.</pre>}
        <div className={`process-meta ${result.success ? 'ok' : 'bad'}`}><span>{result.success ? '✓' : '×'} Process {result.success ? 'finished' : 'failed'} with exit code {result.exitCode}</span><span>{result.durationMs} ms · {result.stage}</span></div>
      </>}
    </div>
  </section>;
}

function AssistantPanel({ analysis, analyzing, onAnalyze, onClose }) {
  return <aside className="assistant-panel">
    <div className="assistant-head"><div className="ai-icon"><WandSparkles size={18} /></div><span><strong>Debug Assistant</strong><small><i /> Ready to analyze</small></span><button className="icon-button" onClick={onClose}><X size={17} /></button></div>
    {!analysis && !analyzing && <div className="assistant-empty">
      <div className="orb"><Bot size={34} /></div><h3>Let’s inspect your code</h3><p>I’ll look for syntax errors, risky patterns, and opportunities to make your code clearer or faster.</p>
      <button className="ai-button" onClick={onAnalyze}><Sparkles size={16} /> Analyze current file</button>
      <div className="ai-capabilities"><span><Check size={13} /> Line-level findings</span><span><Check size={13} /> Stack trace explanations</span><span><Check size={13} /> Optimization tips</span></div>
    </div>}
    {analyzing && <div className="analyzing"><div className="scan-code"><span /><span /><span /><span /><i /></div><LoaderCircle className="spin" size={20} /><strong>Reading your code…</strong><small>Checking structure, syntax, and common pitfalls</small></div>}
    {analysis && !analyzing && <div className="analysis-results">
      <div className="analysis-summary"><Sparkles size={16} /><span><strong>Analysis complete</strong><small>{analysis.summary}</small></span></div>
      {analysis.issues?.length > 0 ? <div className="finding-list">
        <h4>Findings <em>{analysis.issues.length}</em></h4>
        {analysis.issues.map((item, index) => <article className={`finding ${item.severity}`} key={`${item.line}-${index}`}>
          <div className="finding-top"><span>{item.type}</span><code>line {item.line}</code></div><p>{item.message}</p><small><Lightbulb size={13} /> {item.suggestion}</small>
        </article>)}
      </div> : <div className="clean-card"><Check size={18} /><span><strong>Looking clean</strong><small>No obvious correctness issues found.</small></span></div>}
      {analysis.optimizations?.length > 0 && <div className="tip-list"><h4>Optimization ideas</h4>{analysis.optimizations.map((tip, index) => <p key={index}><Zap size={13} />{tip}</p>)}</div>}
      <div className="explanation"><h4>What to do next</h4><p>{analysis.explanation}</p></div>
      <button className="reanalyze" onClick={onAnalyze}><RotateCcw size={14} /> Analyze again</button>
      <div className="provider-note"><Cpu size={12} /> {analysis.provider === 'llm' ? 'AI-enhanced analysis' : 'Local static analysis · no code leaves your machine'}</div>
    </div>}
  </aside>;
}

function Workspace({ roomId, userName, onLeave }) {
  const [room, setRoom] = useState(null);
  const [code, setCode] = useState('');
  const [language, setLanguage] = useState('python');
  const [participants, setParticipants] = useState([]);
  const [snapshots, setSnapshots] = useState([]);
  const [socketState, setSocketState] = useState('connecting');
  const [ownId, setOwnId] = useState('');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(true);
  const [consoleOpen, setConsoleOpen] = useState(true);
  const [result, setResult] = useState(null);
  const [running, setRunning] = useState(false);
  const [analysis, setAnalysis] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [toast, setToast] = useState(null);
  const [fatal, setFatal] = useState('');
  const socketRef = useRef(null);
  const changeTimer = useRef(null);
  const latestCode = useRef('');

  const loadSnapshots = useCallback(async () => {
    try { const data = await api(`/api/rooms/${roomId}/snapshots`); setSnapshots(data.snapshots); } catch { /* non-fatal */ }
  }, [roomId]);

  useEffect(() => {
    let mounted = true;
    api(`/api/rooms/${roomId}`).then(({ room: value }) => {
      if (!mounted) return;
      setRoom(value); setCode(value.code); latestCode.current = value.code; setLanguage(value.language); loadSnapshots();
    }).catch((err) => setFatal(err.message));
    return () => { mounted = false; };
  }, [roomId, loadSnapshots]);

  useEffect(() => {
    const socket = io({ transports: ['websocket', 'polling'] });
    socketRef.current = socket;
    socket.on('connect', () => {
      setOwnId(socket.id); setSocketState('connected');
      socket.emit('room:join', { roomId, name: userName }, (reply) => { if (!reply?.ok) setFatal(reply?.error || 'Could not join room'); });
    });
    socket.on('disconnect', () => setSocketState('offline'));
    socket.on('connect_error', () => setSocketState('offline'));
    socket.on('room:state', (value) => { setRoom(value); setCode(value.code); latestCode.current = value.code; setLanguage(value.language); });
    socket.on('participants:update', setParticipants);
    socket.on('code:changed', ({ code: next }) => { setCode(next); latestCode.current = next; });
    socket.on('language:changed', ({ language: next }) => setLanguage(next));
    socket.on('cursor:moved', ({ userId, line, column }) => setParticipants((items) => items.map((item) => item.id === userId ? { ...item, line, column } : item)));
    return () => { clearTimeout(changeTimer.current); socket.disconnect(); };
  }, [roomId, userName]);

  const changeCode = (next) => {
    latestCode.current = next;
    clearTimeout(changeTimer.current);
    changeTimer.current = setTimeout(() => socketRef.current?.emit('code:change', { roomId, code: next }), 90);
  };

  const moveCursor = (line, column) => {
    socketRef.current?.emit('cursor:move', { roomId, line, column });
    setParticipants((items) => items.map((item) => item.id === ownId ? { ...item, line, column } : item));
  };

  const changeLanguage = (next) => {
    setLanguage(next); setRoom((current) => ({ ...current, language: next })); setAnalysis(null); setResult(null);
    socketRef.current?.emit('language:change', { roomId, language: next });
  };

  const runCode = async () => {
    setRunning(true); setConsoleOpen(true); setResult(null);
    try { setResult(await api('/api/execute', { method: 'POST', body: JSON.stringify({ language, code: latestCode.current }) })); }
    catch (err) { setResult({ success: false, exitCode: 1, stderr: err.message, stdout: '', durationMs: 0, stage: 'request' }); }
    finally { setRunning(false); }
  };

  const analyze = async () => {
    setAssistantOpen(true); setAnalyzing(true);
    try { setAnalysis(await api('/api/debug', { method: 'POST', body: JSON.stringify({ language, code: latestCode.current, stderr: result?.stderr || '' }) })); }
    catch (err) { setToast({ message: err.message, tone: 'error' }); }
    finally { setAnalyzing(false); }
  };

  const saveSnapshot = async () => {
    try {
      await api(`/api/rooms/${roomId}/snapshots`, { method: 'POST', body: JSON.stringify({ code: latestCode.current, language, author: userName, label: `Checkpoint ${snapshots.length + 1}` }) });
      await loadSnapshots(); setToast({ message: 'Snapshot saved' });
    } catch (err) { setToast({ message: err.message, tone: 'error' }); }
  };

  const restoreSnapshot = (snapshot) => {
    setCode(snapshot.code); latestCode.current = snapshot.code; setLanguage(snapshot.language);
    socketRef.current?.emit('code:change', { roomId, code: snapshot.code });
    socketRef.current?.emit('language:change', { roomId, language: snapshot.language });
    setToast({ message: `Restored ${snapshot.label}` });
  };

  const share = async () => {
    const url = window.location.href;
    try { await navigator.clipboard.writeText(url); setToast({ message: 'Invite link copied' }); }
    catch { setToast({ message: `Room code: ${roomId}` }); }
  };

  if (fatal) return <div className="fatal"><Brand /><div><h2>Couldn’t open this room</h2><p>{fatal}</p><button className="primary" onClick={onLeave}>Back to home</button></div></div>;
  if (!room) return <div className="loading-screen"><Brand /><LoaderCircle className="spin" size={24} /><span>Opening your workspace…</span></div>;

  return <div className="app-shell">
    <header className="topbar">
      <Brand />
      <div className="room-crumb"><span>/</span><strong>{room.name}</strong><button onClick={share} title="Copy room code"><code>{roomId}</code><Copy size={12} /></button></div>
      <div className="top-actions">
        <div className={`connection ${socketState}`}><i />{socketState === 'connected' ? 'Live' : socketState}</div>
        <AvatarStack participants={participants} ownId={ownId} />
        <button className="secondary compact" onClick={share}><Share2 size={15} /> Invite</button>
        <button className="icon-button leave" onClick={onLeave} title="Leave room"><LogOut size={17} /></button>
      </div>
    </header>
    <div className="app-body">
      <Sidebar room={{ ...room, language }} participants={participants} ownId={ownId} snapshots={snapshots} onSnapshot={saveSnapshot} onRestore={restoreSnapshot} collapsed={sidebarCollapsed} onToggle={() => setSidebarCollapsed((value) => !value)} />
      <main className="workspace">
        <div className="editor-toolbar">
          <div className="file-tab"><span className="language-dot" style={{ background: languageMeta[language].color }} /><strong>main.{languageMeta[language].extension}</strong><span className="unsaved">●</span></div>
          <div className="editor-actions">
            <div className="select-wrap"><Code2 size={14} /><select value={language} onChange={(e) => changeLanguage(e.target.value)}>{Object.entries(languageMeta).map(([id, item]) => <option key={id} value={id}>{item.label}</option>)}</select><ChevronDown size={13} /></div>
            <button className="analyze-button" onClick={analyze} disabled={analyzing}><Sparkles size={15} /> Analyze</button>
            <button className="run-button" onClick={runCode} disabled={running}>{running ? <LoaderCircle className="spin" size={15} /> : <Play size={15} fill="currentColor" />} Run</button>
          </div>
        </div>
        <div className={`work-grid ${assistantOpen ? '' : 'assistant-closed'}`}>
          <div className="editor-column">
            <CodeArea code={code} setCode={setCode} participants={participants} ownId={ownId} onCursor={moveCursor} onChange={changeCode} language={language} />
            {consoleOpen ? <ConsolePanel result={result} running={running} onClose={() => setConsoleOpen(false)} /> : <button className="open-console" onClick={() => setConsoleOpen(true)}><Terminal size={14} /> Open output</button>}
          </div>
          {assistantOpen ? <AssistantPanel analysis={analysis} analyzing={analyzing} onAnalyze={analyze} onClose={() => setAssistantOpen(false)} /> : <button className="open-assistant" onClick={() => setAssistantOpen(true)}><Bot size={18} /><span>Debug Assistant</span></button>}
        </div>
        <footer className="statusbar"><span><GitBranch size={12} /> main</span><span><Activity size={12} /> {socketState === 'connected' ? 'All changes synced' : 'Reconnecting…'}</span><span className="status-spacer" /><span>Spaces: 4</span><span>UTF-8</span><span>{languageMeta[language].label}</span></footer>
      </main>
    </div>
    {toast && <Toast {...toast} onDone={() => setToast(null)} />}
  </div>;
}

export default function App() {
  const params = new URLSearchParams(window.location.search);
  const [roomId, setRoomId] = useState(params.get('room') || '');
  const [userName, setUserName] = useState(localStorage.getItem('codecollab:name') || '');

  const enter = (id, name) => {
    setRoomId(id); setUserName(name);
    const url = new URL(window.location.href); url.searchParams.set('room', id); window.history.pushState({}, '', url);
  };
  const leave = () => {
    setRoomId(''); const url = new URL(window.location.href); url.searchParams.delete('room'); window.history.pushState({}, '', url);
  };
  if (!roomId || !userName) return <Landing onEnter={enter} initialRoomCode={roomId} />;
  return <Workspace roomId={roomId} userName={userName} onLeave={leave} />;
}
