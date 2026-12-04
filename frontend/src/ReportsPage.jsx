import { useEffect, useRef, useState } from 'react'
import AccountControls from './AccountControls.jsx'
import { ArrowLeftIcon } from './Icons.jsx'
import ThemeToggle from './ThemeToggle.jsx'
import ContrastCharts from './ContrastCharts.jsx'
import { overlayStyleLabel } from './overlayStyle.js'
import { exportCharacterizationReport, exportProfile, exportProject, importProject, MAX_PROJECT_FILE_SIZE, parseProject } from './projectTransfer.js'
import ResolutionHistory from './ResolutionHistory.jsx'
import SelectedElementDetail from './SelectedElementDetail.jsx'
import { supabase } from './supabaseClient.js'
import './ReportsPage.css'

const PAGE_SIZE = 20
const BUCKET = 'characterization-images'

function formattedDate(value) {
  return new Date(value).toLocaleString()
}

function formattedNumber(value, digits = 3) {
  return Number(value).toFixed(digits)
}

function ReportDetail({ userId, selectedId, onDelete, deleting, onExport, exporting, exportBusy }) {
  const [detail, setDetail] = useState(null)
  const [detailLoading, setDetailLoading] = useState(true)
  const [detailError, setDetailError] = useState('')
  const [images, setImages] = useState(null)
  const [imageMode, setImageMode] = useState('overlay')
  const [imageError, setImageError] = useState(false)

  useEffect(() => {
    let cancelled = false
    const urls = []
    async function loadDetail() {
      try {
        const { data: report, error: reportError } = await supabase
          .from('characterization_reports')
          .select('*')
          .eq('id', selectedId)
          .eq('user_id', userId)
          .single()
        if (reportError) throw reportError
        if (cancelled) return
        setDetail(report)

        const bucket = supabase.storage.from(BUCKET)
        const [original, overlay] = await Promise.all([
          bucket.download(report.original_path),
          bucket.download(report.overlay_path),
        ])
        if (overlay.error) throw overlay.error
        if (cancelled) return
        const overlayUrl = URL.createObjectURL(overlay.data)
        urls.push(overlayUrl)
        const originalUrl = original.error ? null : URL.createObjectURL(original.data)
        if (originalUrl) urls.push(originalUrl)
        setImages({ original: originalUrl, overlay: overlayUrl })
        if (original.error) setDetailError(`Original image unavailable: ${original.error.message}`)
      } catch (error) {
        if (!cancelled) setDetailError(error.message || 'Could not load this report.')
      } finally {
        if (!cancelled) setDetailLoading(false)
      }
    }
    loadDetail()
    return () => {
      cancelled = true
      urls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [userId, selectedId])

  const selectedImage = images?.[imageMode]

  return <>
    <div className="reports-heading">
      <div><h2 title={detail?.original_name}>{detail?.original_name || 'Report'}</h2><span>{detail ? formattedDate(detail.created_at) : 'Loading…'}</span></div>
      {detail && <div className="reports-actions">
        {images?.original && <a className="tool-button" href={images.original} download={detail.original_name}>Download original</a>}
        {images?.overlay && <a className="tool-button" href={images.overlay} download="overlay.png">Download overlay</a>}
        <select className="reports-export-select" aria-label="Export selected project" defaultValue="" onChange={(event) => { const kind = event.target.value; event.target.value = ''; onExport(detail, kind) }} disabled={exportBusy}>
          <option value="" disabled>{exporting ? 'Exporting…' : 'Export…'}</option>
          <option value="profile" disabled={!detail.profile_snapshot?.name}>Profile</option>
          <option value="report">Characterization report</option>
          <option value="project">Whole project</option>
        </select>
        <button className="tool-button reports-delete" type="button" onClick={() => onDelete(detail)} disabled={deleting}>{deleting ? 'Deleting…' : 'Delete project'}</button>
      </div>}
    </div>
    {detailError && <div className="reports-alert" role="alert">{detailError}</div>}
    {detailLoading && <p className="reports-muted reports-loading">Loading report and images…</p>}
    {detail && <div className="reports-detail-grid">
      <div className="reports-image-panel">
        <div className="reports-image-toolbar">
          <div className="segmented" aria-label="Saved image view">
            <button type="button" className={imageMode === 'overlay' ? 'active' : ''} onClick={() => { setImageMode('overlay'); setImageError(false) }}>Overlay</button>
            <button type="button" className={imageMode === 'original' ? 'active' : ''} onClick={() => { setImageMode('original'); setImageError(false) }} disabled={!images?.original}>Original</button>
          </div>
          <span>{detail.image_width} × {detail.image_height} px</span>
        </div>
        <div className="reports-image-viewer">
          {selectedImage && !imageError ? <img src={selectedImage} alt={imageMode === 'overlay' ? 'Saved characterization overlay' : 'Original characterization image'} onError={() => setImageError(true)} /> :
            <p>{imageError ? 'This image format cannot be previewed here. Download it to view it.' : detailLoading ? 'Loading image…' : 'Image unavailable.'}</p>}
        </div>
      </div>
      <aside className="reports-data">
        <h3>Characterization</h3>
        <dl className="reports-facts">
          <div><dt>Microscope</dt><dd>{detail.profile_snapshot?.name || 'Unassigned'}</dd></div>
          <div><dt>Best group / element</dt><dd>G{detail.best_group} E{detail.best_element}</dd></div>
          <div><dt>Resolving power</dt><dd>{formattedNumber(detail.lp_per_mm)} lp/mm</dd></div>
          <div><dt>Resolution</dt><dd>{formattedNumber(detail.resolution_mm, 4)} mm</dd></div>
          <div><dt>Scanline overlay</dt><dd>{overlayStyleLabel(detail.overlay_style)}</dd></div>
          <div><dt>Image flipped</dt><dd>{detail.flipped === null ? 'Auto' : detail.flipped ? 'Yes' : 'No'}</dd></div>
        </dl>
        <SelectedElementDetail elements={detail.result?.elements} best={{ group: detail.best_group, element: detail.best_element }} />
        {detail.profile_id && <ResolutionHistory userId={userId} profileId={detail.profile_id} selectedId={selectedId} />}
        {detail.profile_snapshot && <>
          <h3>Profile at analysis</h3>
          <dl className="reports-facts">
            {[
              ['Description', detail.profile_snapshot.description],
              ['Flip setting', detail.profile_snapshot.flip_setting],
            ].filter(([, value]) => value !== null && value !== '').map(([label, value]) =>
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
        </>}
        {detail.provenance && <details className="reports-json"><summary>Code, model and calibration versions</summary><pre>{JSON.stringify(detail.provenance, null, 2)}</pre></details>}
        <ContrastCharts elements={detail.result?.elements} />
        <h3>Measured elements</h3>
        {detail.result?.elements?.length ? <div className="reports-table-wrap"><table className="reports-elements"><thead><tr><th>Element</th><th>lp/mm</th><th>Score</th></tr></thead><tbody>
          {detail.result.elements.map((element, index) => <tr key={`${element.group}-${element.element}-${index}`} className={element.selected ? 'best' : ''}><td>G{element.group} E{element.element}</td><td>{formattedNumber(element.lp_per_mm)}</td><td>{formattedNumber(element.contrast_score, 2)}</td></tr>)}
        </tbody></table></div> : <p className="reports-muted">No element details saved.</p>}
        <details className="reports-json"><summary>Raw result JSON</summary><pre>{JSON.stringify(detail.result, null, 2)}</pre></details>
      </aside>
    </div>}
  </>
}

function ReportsContent({ userId }) {
  const [reports, setReports] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [listLoading, setListLoading] = useState(true)
  const [listError, setListError] = useState('')
  const [deleteError, setDeleteError] = useState('')
  const [deletingId, setDeletingId] = useState(null)
  const [hasMore, setHasMore] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)
  const [profiles, setProfiles] = useState([])
  const [profileFilter, setProfileFilter] = useState('all')
  const listRequestRef = useRef(null)
  const importInputRef = useRef(null)
  const [transferPending, setTransferPending] = useState(false)
  const [transferNotice, setTransferNotice] = useState(null)
  const [exportingId, setExportingId] = useState(null)
  const [importedId, setImportedId] = useState(null)
  const [pageOffset, setPageOffset] = useState(0)

  useEffect(() => {
    let active = true
    supabase.from('microscope_profiles').select('id,name').eq('user_id', userId).order('name')
      .then(({ data }) => { if (active) setProfiles(data || []) })
    return () => { active = false }
  }, [userId, refreshKey])

  useEffect(() => {
    const request = { active: true }
    listRequestRef.current = request
    async function loadFirstPage() {
      let query = supabase
        .from('characterization_reports')
        .select('id,created_at,original_name,best_group,best_element,lp_per_mm,profile_snapshot')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(0, PAGE_SIZE - 1)
      if (profileFilter !== 'all') query = profileFilter === 'unassigned' ? query.is('profile_id', null) : query.eq('profile_id', profileFilter)
      const { data, error } = await query
      if (!request.active) return
      if (error) setListError(error.message)
      else {
        let visible = data || []
        if (importedId && !visible.some((report) => report.id === importedId)) {
          const imported = await supabase.from('characterization_reports')
            .select('id,created_at,original_name,best_group,best_element,lp_per_mm,profile_snapshot')
            .eq('id', importedId).eq('user_id', userId).single()
          if (!request.active) return
          if (!imported.error) {
            visible = [imported.data, ...visible]
          }
        }
        setPageOffset((data || []).length)
        setReports(visible)
        setSelectedId((current) => visible.some((report) => report.id === importedId) ? importedId : visible.some((report) => report.id === current) ? current : visible[0]?.id || null)
        setHasMore((data || []).length === PAGE_SIZE)
      }
      setListLoading(false)
    }
    loadFirstPage()
    return () => {
      request.active = false
    }
  }, [userId, refreshKey, profileFilter, importedId])

  async function exportSelected(report, kind) {
    if (transferPending) return
    setTransferPending(true)
    setExportingId(report.id)
    setTransferNotice(null)
    try {
      const exportFile = kind === 'profile' ? exportProfile(report)
        : kind === 'report' ? exportCharacterizationReport(report)
          : kind === 'project' ? await exportProject(supabase, userId, report.id)
            : null
      if (!exportFile) throw new Error('Choose an export type.')
      const blob = new Blob([JSON.stringify(exportFile, null, 2)], { type: 'application/json' })
      if (blob.size > MAX_PROJECT_FILE_SIZE) throw new Error('Export exceeds the 150 MB transfer limit.')
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      const name = kind === 'profile' ? report.profile_snapshot.name : report.original_name.replace(/\.[^.]+$/, '')
      link.download = `${name.replace(/[^a-z0-9_-]+/gi, '-') || 'export'}-${kind}.optsuite.json`
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 60000)
      setTransferNotice({ type: 'success', text: {
        profile: 'Microscope profile exported as JSON.',
        report: 'Characterization report exported as JSON.',
        project: 'Whole project exported with its analysis and both images.',
      }[kind] })
    } catch (error) {
      setTransferNotice({ type: 'error', text: `Could not export: ${error.message || 'Please try again.'}` })
    } finally {
      setTransferPending(false)
      setExportingId(null)
    }
  }

  async function importSelected(file) {
    if (!file || transferPending) return
    setTransferPending(true)
    setTransferNotice(null)
    try {
      if (file.size > MAX_PROJECT_FILE_SIZE) throw new Error('Project file is too large (150 MB maximum).')
      const parsed = parseProject(await file.text())
      const id = await importProject(supabase, userId, parsed)
      setImportedId(id)
      setProfileFilter('all')
      setReports([])
      setSelectedId(id)
      setListLoading(true)
      setRefreshKey((value) => value + 1)
      setTransferNotice({ type: 'success', text: 'Project imported. Its data and images are now in My projects.' })
    } catch (error) {
      setTransferNotice({ type: 'error', text: `Could not import project: ${error.message || 'Please try again.'}` })
    } finally {
      setTransferPending(false)
    }
  }

  async function loadMore() {
    if (listLoading || !hasMore) return
    const request = listRequestRef.current
    const offset = pageOffset
    setListLoading(true)
    setListError('')
    let query = supabase
      .from('characterization_reports')
      .select('id,created_at,original_name,best_group,best_element,lp_per_mm,profile_snapshot')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(offset, offset + PAGE_SIZE - 1)
    if (profileFilter !== 'all') query = profileFilter === 'unassigned' ? query.is('profile_id', null) : query.eq('profile_id', profileFilter)
    const { data, error } = await query
    if (!request?.active) return
    if (error) setListError(error.message)
    else {
      setReports((current) => [...current, ...(data || []).filter((report) => !current.some((item) => item.id === report.id))])
      setPageOffset(offset + (data || []).length)
      setHasMore((data || []).length === PAGE_SIZE)
    }
    setListLoading(false)
  }

  function retry() {
    setReports([])
    setSelectedId(null)
    setHasMore(false)
    setListError('')
    setListLoading(true)
    setRefreshKey((value) => value + 1)
  }

  async function deleteReport(report) {
    if (deletingId || !window.confirm(`Permanently delete "${report.original_name}" and its saved images?`)) return
    setDeletingId(report.id)
    setDeleteError('')
    let reportDeleted = false
    try {
      const { data, error } = await supabase
        .from('characterization_reports')
        .delete()
        .eq('id', report.id)
        .eq('user_id', userId)
        .select('id')
      if (error) throw error
      if (!data?.length) throw new Error('Report was not found. Refresh the list and try again.')

      reportDeleted = true
      retry()
      const { error: storageError } = await supabase.storage.from(BUCKET).remove([report.original_path, report.overlay_path])
      if (storageError) throw storageError
    } catch (error) {
      setDeleteError(reportDeleted
        ? `Report deleted, but its saved images could not be removed: ${error.message || 'Please try again.'}`
        : `Could not delete report: ${error.message || 'Please try again.'}`)
    } finally {
      setDeletingId(null)
    }
  }

  return <main className="reports-layout">
    <aside className="reports-sidebar" aria-label="Saved projects">
      <div className="reports-sidebar-heading"><h1>My projects</h1><span>{reports.length}{hasMore ? '+' : ''}</span></div>
      <div className="reports-import-actions">
        <input ref={importInputRef} className="visually-hidden" type="file" accept=".json,.optsuite.json,application/json" onChange={(event) => { importSelected(event.target.files?.[0]); event.target.value = '' }} />
        <button className="tool-button" type="button" onClick={() => importInputRef.current?.click()} disabled={transferPending}>{transferPending && !exportingId ? 'Importing…' : 'Import project'}</button>
      </div>
      {transferNotice && <div className={`reports-transfer-notice ${transferNotice.type}`} role={transferNotice.type === 'error' ? 'alert' : 'status'}>{transferNotice.text}</div>}
      <select className="reports-filter" aria-label="Filter reports by microscope" value={profileFilter} onChange={(event) => { setImportedId(null); setProfileFilter(event.target.value); setReports([]); setSelectedId(null); setListLoading(true); setListError('') }}>
        <option value="all">All microscopes</option>
        {profiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.name}</option>)}
        <option value="unassigned">Older unassigned reports</option>
      </select>
      {listError && <div className="reports-alert" role="alert">Could not load reports: {listError}<button type="button" onClick={retry}>Retry</button></div>}
      {listLoading && reports.length === 0 && <p className="reports-muted">Loading reports…</p>}
      {!listLoading && !listError && reports.length === 0 && <p className="reports-muted">No projects yet. Import a project, or analyze an image in the workspace and choose Save project.</p>}
      <div className="reports-list">
        {reports.map((report) => <button key={report.id} className={`reports-list-item ${report.id === selectedId ? 'selected' : ''}`} type="button" aria-pressed={report.id === selectedId} onClick={() => setSelectedId(report.id)}>
          <strong title={report.original_name}>{report.original_name}</strong>
          <span>{report.profile_snapshot?.name || 'Unassigned microscope'}</span>
          <span>{formattedDate(report.created_at)}</span>
          <small>G{report.best_group} E{report.best_element} · {formattedNumber(report.lp_per_mm)} lp/mm</small>
        </button>)}
      </div>
      {hasMore && <button className="reports-load-more" type="button" onClick={loadMore} disabled={listLoading}>{listLoading ? 'Loading…' : 'Load more'}</button>}
    </aside>

    <section className="reports-main" aria-label="Report details">
      {deleteError && <div className="reports-alert" role="alert">{deleteError}</div>}
      {selectedId ? <ReportDetail key={selectedId} userId={userId} selectedId={selectedId} onDelete={deleteReport} deleting={deletingId === selectedId} onExport={exportSelected} exporting={exportingId === selectedId} exportBusy={transferPending} /> : <div className="reports-centered reports-empty">Select a project to view it.</div>}
    </section>
  </main>
}

export default function ReportsPage({ session, sessionLoading }) {
  const userId = session?.user?.id
  return <div className="reports-page">
    <header className="toolbar reports-toolbar">
      <div className="brand">OptiSuite Web</div>
      <span className="toolbar-divider" />
      <a className="tool-button" href="#/analysis"><ArrowLeftIcon />Workspace</a>
      <span className="reports-toolbar-title">Your projects</span>
      <div className="toolbar-spacer" />
      <ThemeToggle />
      <AccountControls session={session} sessionLoading={sessionLoading} />
    </header>
    {sessionLoading ? <div className="reports-centered">Loading account…</div> : userId ? (
      <ReportsContent key={userId} userId={userId} />
    ) : <div className="reports-centered"><h1>Your projects</h1><p>Sign in to view your saved projects.</p></div>}
  </div>
}
