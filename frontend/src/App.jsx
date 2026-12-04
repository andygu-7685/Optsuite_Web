import { useEffect, useRef, useState } from 'react'
import { getAnalysis, getOverlayObjectUrl, uploadAnalysis } from './api.js'
import AccountControls from './AccountControls.jsx'
import ContrastCharts from './ContrastCharts.jsx'
import { ChevronRightIcon, CloseIcon } from './Icons.jsx'
import LandingPage from './LandingPage.jsx'
import MicroscopeProfiles from './MicroscopeProfiles.jsx'
import { customOverlayStyle, overlayStyleLabel, parseOverlayStyle } from './overlayStyle.js'
import { snapshotProfile } from './profileSnapshot.js'
import ReportsPage from './ReportsPage.jsx'
import { saveCharacterizationReport } from './saveReport.js'
import SelectedElementDetail from './SelectedElementDetail.jsx'
import SettingsPage from './SettingsPage.jsx'
import ThemeToggle from './ThemeToggle.jsx'
import { supabase } from './supabaseClient.js'
import './App.css'

function pageFromHash() {
  if (new URLSearchParams(window.location.search).get('recover') === '1') return 'workspace'
  if (window.location.hash === '#/settings') return 'settings'
  if (window.location.hash === '#/reports') return 'reports'
  if (window.location.hash === '#/analysis') return 'workspace'
  return 'landing'
}

function formatSize(bytes) {
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.round(bytes / 1024)} KB`
}

function formatResolution(value) {
  const mm = Number(value)
  return `${mm.toFixed(4)} mm (${(mm * 1000).toFixed(1)} µm)`
}

export default function App() {
  const [page, setPage] = useState(pageFromHash)
  const fileInputRef = useRef(null)
  const uploadRequestRef = useRef(0)
  const previewObjectUrlRef = useRef(null)
  const overlayObjectUrlRef = useRef(null)
  const sessionUserIdRef = useRef(null)
  const [selectedFile, setSelectedFile] = useState(null)
  const [previewUrl, setPreviewUrl] = useState(null)
  const [imageDimensions, setImageDimensions] = useState('')
  const [overlayUrl, setOverlayUrl] = useState(null)
  const [overlayStyle, setOverlayStyle] = useState('classic')
  const [widthInput, setWidthInput] = useState(null)
  const [flipSetting, setFlipSetting] = useState('auto')
  const [selectedProfile, setSelectedProfile] = useState(null)
  const [runProfile, setRunProfile] = useState(null)
  const [runFlipSetting, setRunFlipSetting] = useState('auto')
  const [analysisJob, setAnalysisJob] = useState(null)
  const [analysisResult, setAnalysisResult] = useState(null)
  const [phase, setPhase] = useState('idle')
  const [errorMessage, setErrorMessage] = useState('')
  const [view, setView] = useState('original')
  const [zoom, setZoom] = useState('fit')
  const [dragging, setDragging] = useState(false)
  const [overlayLoading, setOverlayLoading] = useState(false)
  const [jsonOpen, setJsonOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [session, setSession] = useState(null)
  const [sessionLoading, setSessionLoading] = useState(Boolean(supabase))
  const [savePending, setSavePending] = useState(false)
  const [savedReportKey, setSavedReportKey] = useState(null)
  const [saveNotice, setSaveNotice] = useState(null)

  const busy = ['uploading', 'queued', 'running'].includes(phase)
  const done = phase === 'done'
  const currentReportKey = session?.user && analysisJob ? `${session.user.id}:${analysisJob.id}:${overlayStyle}` : null
  const selectedStyle = parseOverlayStyle(overlayStyle)
  const statusText = errorMessage || {
    idle: 'Ready',
    ready: 'Image loaded',
    uploading: 'Uploading…',
    queued: 'Queued',
    running: 'Analyzing…',
    done: 'Complete',
    error: 'Failed',
  }[phase]

  useEffect(() => {
    if (!supabase) return
    const { data } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'PASSWORD_RECOVERY') {
        const url = new URL(window.location.href)
        url.searchParams.set('recover', '1')
        url.hash = '#/analysis'
        window.history.replaceState(window.history.state, '', url)
        setPage('workspace')
      }
      if (nextSession?.user?.id !== sessionUserIdRef.current) {
        setSelectedProfile(null)
        setRunProfile(null)
      }
      sessionUserIdRef.current = nextSession?.user?.id || null
      setSession(nextSession)
      setSessionLoading(false)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    function onHashChange() {
      setPage(pageFromHash())
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  function replaceOverlayUrl(url) {
    if (overlayObjectUrlRef.current) URL.revokeObjectURL(overlayObjectUrlRef.current)
    overlayObjectUrlRef.current = url
    setOverlayUrl(url)
  }

  function replacePreviewUrl(url) {
    if (previewObjectUrlRef.current) URL.revokeObjectURL(previewObjectUrlRef.current)
    previewObjectUrlRef.current = url
    setPreviewUrl(url)
  }

  useEffect(() => () => {
    if (previewObjectUrlRef.current) URL.revokeObjectURL(previewObjectUrlRef.current)
    if (overlayObjectUrlRef.current) URL.revokeObjectURL(overlayObjectUrlRef.current)
  }, [])

  useEffect(() => {
    if (!previewUrl) return
    let cancelled = false
    const image = new Image()
    image.onload = () => {
      if (!cancelled) setImageDimensions(`${image.naturalWidth} × ${image.naturalHeight}`)
    }
    image.src = previewUrl
    return () => { cancelled = true }
  }, [previewUrl])

  useEffect(() => {
    if (!analysisJob) return
    let cancelled = false
    let timeoutId
    async function poll() {
      try {
        const response = await getAnalysis(analysisJob.id, analysisJob.token)
        if (cancelled) return
        if (response.status === 'completed') {
          setAnalysisResult(response.result)
          setPhase('done')
          setView('overlay')
          setOverlayLoading(true)
        } else if (response.status === 'failed') {
          setPhase('error')
          setErrorMessage(response.error || 'Analysis failed')
        } else {
          setPhase(response.status === 'running' ? 'running' : 'queued')
          timeoutId = window.setTimeout(poll, 2000)
        }
      } catch (error) {
        if (!cancelled) {
          setPhase('error')
          setErrorMessage(`Analysis request failed: ${error.message}`)
        }
      }
    }
    poll()
    return () => {
      cancelled = true
      window.clearTimeout(timeoutId)
    }
  }, [analysisJob])

  useEffect(() => {
    if (!analysisJob || !analysisResult) return
    let cancelled = false
    getOverlayObjectUrl(analysisJob.id, analysisJob.token, overlayStyle)
      .then((url) => {
        if (cancelled) URL.revokeObjectURL(url)
        else replaceOverlayUrl(url)
      })
      .catch((error) => {
        if (!cancelled) setErrorMessage(`Overlay request failed: ${error.message}`)
      })
      .finally(() => {
        if (!cancelled) setOverlayLoading(false)
      })
    return () => { cancelled = true }
  }, [analysisJob, analysisResult, overlayStyle])

  function loadFile(file) {
    if (!file || savePending) return
    if (!file.type.startsWith('image/')) {
      setErrorMessage('Choose an image file to continue.')
      return
    }
    ++uploadRequestRef.current
    setSelectedFile(file)
    replacePreviewUrl(URL.createObjectURL(file))
    replaceOverlayUrl(null)
    setImageDimensions('')
    setAnalysisJob(null)
    setAnalysisResult(null)
    setOverlayLoading(false)
    setPhase('ready')
    setErrorMessage('')
    setView('original')
    setZoom('fit')
    setJsonOpen(false)
    setSaveNotice(null)
    setSavedReportKey(null)
    setRunProfile(null)
  }

  function submitImage() {
    if (!selectedFile || busy || savePending) return
    const requestId = ++uploadRequestRef.current
    setPhase('uploading')
    setErrorMessage('')
    setAnalysisJob(null)
    setAnalysisResult(null)
    setOverlayLoading(false)
    replaceOverlayUrl(null)
    setView('original')
    setSaveNotice(null)
    setSavedReportKey(null)
    setRunProfile(snapshotProfile(selectedProfile))
    setRunFlipSetting(flipSetting)
    uploadAnalysis(selectedFile, overlayStyle, flipSetting === 'auto' ? null : flipSetting === 'yes')
      .then((job) => {
        if (requestId === uploadRequestRef.current) {
          setAnalysisJob(job)
          setPhase('queued')
        }
      })
      .catch((error) => {
        if (requestId === uploadRequestRef.current) {
          setPhase('error')
          setErrorMessage(`Upload failed: ${error.message}`)
        }
      })
  }

  function changeFlipSetting(value) {
    if (value === flipSetting || savePending) return
    ++uploadRequestRef.current
    setFlipSetting(value)
    setAnalysisJob(null)
    setAnalysisResult(null)
    replaceOverlayUrl(null)
    setOverlayLoading(false)
    setView('original')
    setPhase(selectedFile ? 'ready' : 'idle')
    setErrorMessage('')
    setSaveNotice(null)
    setSavedReportKey(null)
    setRunProfile(null)
  }

  function changeOverlayStyle(style) {
    if (style === overlayStyle || savePending) return
    setOverlayStyle(style)
    if (analysisResult) {
      replaceOverlayUrl(null)
      setOverlayLoading(true)
    }
  }

  async function saveReport() {
    if (!supabase || !currentReportKey || !selectedFile || !overlayUrl || !analysisResult || savePending || savedReportKey === currentReportKey) return
    if (!runProfile) {
      setSaveNotice({ type: 'error', text: 'Choose a microscope profile and analyze again before saving.' })
      return
    }
    if (!analysisResult.provenance) {
      setSaveNotice({ type: 'error', text: 'Run provenance is missing. Analyze again before saving.' })
      return
    }
    setSavePending(true)
    setSaveNotice(null)
    try {
      await saveCharacterizationReport({
        client: supabase,
        userId: session.user.id,
        file: selectedFile,
        overlayUrl,
        result: analysisResult,
        overlayStyle,
        flipped: runFlipSetting === 'auto' ? null : runFlipSetting === 'yes',
        profile: { ...runProfile, overlay_style: overlayStyle, flip_setting: runFlipSetting },
        provenance: analysisResult.provenance,
      })
      setSavedReportKey(currentReportKey)
      setSaveNotice({ type: 'success', text: 'Project saved to your account.' })
    } catch (error) {
      setSaveNotice({ type: 'error', text: `Could not save project: ${error.message || 'Please try again.'}` })
    } finally {
      setSavePending(false)
    }
  }

  useEffect(() => {
    function onKeyDown(event) {
      if (page !== 'workspace') return
      if (event.target.closest?.('[role="dialog"]')) return
      if (savePending) return
      if (!(event.ctrlKey || event.metaKey)) return
      if (event.key.toLowerCase() === 'o') {
        event.preventDefault()
        fileInputRef.current?.click()
      } else if (event.key === 'Enter') {
        event.preventDefault()
        submitImage()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  function downloadResults() {
    if (!analysisResult || !analysisJob) return
    const blob = new Blob([JSON.stringify(analysisResult, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `usaf-analysis-${analysisJob.id}-results.json`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  async function copyResults() {
    if (!analysisResult) return
    try {
      await navigator.clipboard.writeText(JSON.stringify(analysisResult, null, 2))
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1200)
    } catch {
      setCopied(false)
    }
  }

  const best = analysisResult?.best
  const resultRows = best ? [
    ['lp/mm', Number(best.lp_per_mm).toFixed(3)],
    ['Group', best.group],
    ['Element', best.element],
    ['Resolution', formatResolution(best.resolution_mm)],
    ['Image', analysisResult.image ? `${analysisResult.image.width} × ${analysisResult.image.height}` : imageDimensions],
  ] : []
  const shownImage = view === 'overlay' && overlayUrl ? overlayUrl : previewUrl

  function selectProfile(profile) {
    setSelectedProfile(profile)
    if (!analysisJob && profile) {
      setOverlayStyle(profile.overlay_style)
      setFlipSetting(profile.flip_setting)
    }
  }

  if (page === 'reports') {
    return <ReportsPage session={session} sessionLoading={sessionLoading} />
  }

  if (page === 'settings') {
    return <SettingsPage session={session} sessionLoading={sessionLoading} />
  }

  if (page === 'landing') {
    return <LandingPage />
  }

  return (
    <main className="workspace">
      <header className="toolbar">
        <a className="brand" href="#/">OptiSuite Web</a>
        <span className="toolbar-divider" />
        <button className="tool-button" type="button" onClick={() => fileInputRef.current?.click()} disabled={busy || savePending} title="Ctrl+O">Open image…</button>
        <button className="tool-button primary" type="button" onClick={submitImage} disabled={!selectedFile || busy || savePending} title="Ctrl+Enter">{busy ? 'Analyzing…' : done ? 'Re-analyze' : 'Analyze'}</button>
        <span className="toolbar-divider" />
        <a className={`tool-button ${!overlayUrl || overlayLoading ? 'disabled' : ''}`} href={overlayUrl || undefined} download={analysisJob ? `usaf-analysis-${analysisJob.id}-overlay.png` : undefined} aria-disabled={!overlayUrl || overlayLoading} onClick={(event) => { if (!overlayUrl || overlayLoading) event.preventDefault() }}>Export overlay</a>
        <button className="tool-button" type="button" onClick={downloadResults} disabled={!analysisResult}>Export JSON</button>
        {session?.user && <button className="tool-button account-sign-up" type="button" onClick={saveReport} title={!runProfile ? 'Select a microscope profile and analyze an image first' : undefined} disabled={!done || !runProfile || !overlayUrl || overlayLoading || savePending || savedReportKey === currentReportKey}>{savePending ? 'Saving…' : savedReportKey === currentReportKey ? 'Saved' : 'Save project'}</button>}
        <div className="toolbar-spacer" />
        <div className="segmented" aria-label="Image view">
          <button type="button" className={view === 'overlay' && done ? 'active' : ''} onClick={() => setView('overlay')} disabled={!overlayUrl}>Overlay</button>
          <button type="button" className={view === 'original' ? 'active' : ''} onClick={() => setView('original')} disabled={!selectedFile}>Original</button>
        </div>
        <div className="segmented" aria-label="Image zoom">
          <button type="button" className={zoom === 'fit' ? 'active' : ''} onClick={() => setZoom('fit')} disabled={!selectedFile}>Fit</button>
          <button type="button" className={zoom === 'actual' ? 'active' : ''} onClick={() => setZoom('actual')} disabled={!selectedFile}>1:1</button>
        </div>
        {session?.user && <a className="tool-button" href="#/reports">Your projects</a>}
        <ThemeToggle />
        <AccountControls session={session} sessionLoading={sessionLoading} signOutDisabled={savePending} />
      </header>

      <div className="workspace-body">
        <aside className="side-panel left-panel">
          <MicroscopeProfiles key={session?.user?.id || 'anonymous'} userId={session?.user?.id} selectedProfile={selectedProfile} onSelect={selectProfile} disabled={busy || savePending || done} />
          <section className="panel-section input-section">
            <h2>Input</h2>
            {selectedFile ? (
              <dl className="input-details">
                <dt>Name</dt><dd title={selectedFile.name}>{selectedFile.name}</dd>
                <dt>Size</dt><dd>{formatSize(selectedFile.size)}</dd>
                <dt>Type</dt><dd>{(selectedFile.type.split('/')[1] || 'Image').toUpperCase()}</dd>
                <dt>Pixels</dt><dd>{imageDimensions || '—'}</dd>
              </dl>
            ) : <p className="muted">No image</p>}
          </section>
          <section className="panel-section flip-section">
            <h2>Orientation</h2>
            <div className="flip-options" role="radiogroup" aria-label="Image orientation">
              {[['auto', 'Auto'], ['yes', 'Flipped'], ['no', 'Normal']].map(([value, label]) => (
                <button key={value} type="button" role="radio" aria-checked={flipSetting === value} className={flipSetting === value ? 'selected' : ''} onClick={() => changeFlipSetting(value)} disabled={busy || savePending}>
                  {label}
                </button>
              ))}
            </div>
          </section>
          <section className="panel-section style-section">
            <h2>Overlay</h2>
            <div className="overlay-controls">
              <label>Color <input type="color" value={selectedStyle.color} onChange={(event) => changeOverlayStyle(customOverlayStyle(event.target.value, selectedStyle.width))} disabled={savePending} /></label>
              <label>Width (px) <input type="number" min="1" max="20" step="1" value={widthInput?.style === overlayStyle ? widthInput.value : String(selectedStyle.width)} onChange={(event) => { const value = event.target.value; setWidthInput({ style: overlayStyle, value }); const width = Number(value); if (value !== '' && Number.isInteger(width) && width >= 1 && width <= 20) changeOverlayStyle(customOverlayStyle(selectedStyle.color, width)) }} onBlur={() => setWidthInput(null)} disabled={savePending} /></label>
            </div>
          </section>
        </aside>

        <section className={`viewer ${dragging ? 'dragging' : ''}`} aria-label="Image viewer" onDragOver={(event) => { event.preventDefault(); if (!savePending) setDragging(true) }} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false) }} onDrop={(event) => { event.preventDefault(); setDragging(false); if (!busy && !savePending) loadFile(event.dataTransfer.files[0]) }}>
          <input ref={fileInputRef} className="visually-hidden" type="file" accept="image/*" onChange={(event) => { loadFile(event.target.files?.[0]); event.target.value = '' }} />
          {!selectedFile ? (
            <button className="drop-zone" type="button" onClick={() => fileInputRef.current?.click()}>
              <strong>{dragging ? 'Release to open' : 'Drop an image or click to browse'}</strong>
              <span><kbd>Ctrl</kbd> <kbd>O</kbd></span>
            </button>
          ) : <img className={`viewer-image ${zoom === 'fit' ? 'fit' : 'actual'}`} src={shownImage} alt={view === 'overlay' && overlayUrl ? 'USAF group and element overlay' : 'Selected microscope image'} />}
          {busy && <div className="viewer-progress" />}
          {(busy || overlayLoading) && <span className="viewer-status">{overlayLoading ? 'Rendering overlay…' : statusText}</span>}
        </section>

        <aside className="side-panel right-panel">
          <section className="panel-section results-section">
            <h2>Results</h2>
            {!best ? <p className="muted">{busy ? 'Analyzing…' : 'No results'}</p> : (
              <div className="results-content">
                <dl className="result-table">{resultRows.map(([label, value], index) => <div className={index === 0 ? 'primary-row' : undefined} key={label}><dt>{label}</dt><dd title={String(value)}>{value}</dd></div>)}</dl>
              </div>
            )}
          </section>
          {analysisResult?.elements?.length > 0 && <section className="panel-section"><SelectedElementDetail elements={analysisResult.elements} best={best} /></section>}
          {analysisResult?.elements?.length > 0 && <section className="panel-section"><ContrastCharts elements={analysisResult.elements} /></section>}
          {analysisResult && <section className="json-section"><div className="json-heading"><button type="button" onClick={() => setJsonOpen(!jsonOpen)} aria-expanded={jsonOpen}><ChevronRightIcon open={jsonOpen} />Raw JSON</button><button type="button" className="copy-button" onClick={copyResults}>{copied ? 'Copied' : 'Copy'}</button></div>{jsonOpen && <pre>{JSON.stringify(analysisResult, null, 2)}</pre>}</section>}
        </aside>
      </div>

      <footer className="status-bar"><span className={`status-dot ${busy ? 'busy' : done ? 'done' : selectedFile ? 'ready' : ''}`} /><span className="status-message" title={statusText}>{statusText}</span><span className="status-spacer" />{runProfile && <span>Run: {runProfile.name}</span>}<span>Overlay: {overlayStyleLabel(overlayStyle)}</span>{imageDimensions && <span>{imageDimensions} px</span>}</footer>
      {saveNotice && <div className={`save-notice ${saveNotice.type}`} role={saveNotice.type === 'error' ? 'alert' : 'status'}>{saveNotice.text}<button type="button" aria-label="Dismiss save message" onClick={() => setSaveNotice(null)}><CloseIcon /></button></div>}
    </main>
  )
}
