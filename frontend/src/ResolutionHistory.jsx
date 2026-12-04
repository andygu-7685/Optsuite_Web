import { useEffect, useState } from 'react'
import { supabase } from './supabaseClient.js'
import './ResolutionHistory.css'

const WIDTH = 320
const HEIGHT = 180
const PLOT = { left: 48, right: 12, top: 14, bottom: 39 }

function dateLabel(value) {
  return new Date(value).toLocaleDateString()
}

function HistoryPlot({ reports, selectedId }) {
  const values = reports.map((report) => report.lp_per_mm)
  const minimum = Math.min(...values)
  const maximum = Math.max(...values)
  const padding = maximum > minimum ? (maximum - minimum) * 0.15 : maximum * 0.1
  const low = Math.max(0, minimum - padding)
  const high = maximum + padding
  const times = reports.map((report) => new Date(report.created_at).getTime())
  const firstTime = Math.min(...times)
  const lastTime = Math.max(...times)
  const plotWidth = WIDTH - PLOT.left - PLOT.right
  const plotHeight = HEIGHT - PLOT.top - PLOT.bottom
  const x = (report, index) => PLOT.left + (lastTime === firstTime ? (reports.length === 1 ? 0.5 : index / (reports.length - 1)) : (new Date(report.created_at).getTime() - firstTime) / (lastTime - firstTime)) * plotWidth
  const y = (value) => PLOT.top + (high - value) / (high - low) * plotHeight
  const points = reports.map((report, index) => `${x(report, index)},${y(report.lp_per_mm)}`).join(' ')

  return <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label="Resolving power in line pairs per millimeter across saved runs">
    {[low, (low + high) / 2, high].map((value, index) => <g key={index}>
      <line className="history-grid" x1={PLOT.left} x2={WIDTH - PLOT.right} y1={y(value)} y2={y(value)} />
      <text className="history-tick" x={PLOT.left - 6} y={y(value) + 3} textAnchor="end">{value.toFixed(1)}</text>
    </g>)}
    {reports.length > 1 && <polyline className="history-line" points={points} />}
    {reports.map((report, index) => <circle key={report.id} cx={x(report, index)} cy={y(report.lp_per_mm)} r={report.id === selectedId ? 4.5 : 2.8} className={report.id === selectedId ? 'history-point selected' : 'history-point'}>
      <title>{`${new Date(report.created_at).toLocaleString()} · ${report.lp_per_mm.toFixed(3)} lp/mm${report.id === selectedId ? ' · selected report' : ''}`}</title>
    </circle>)}
    <text className="history-tick" x={PLOT.left} y={HEIGHT - 18} textAnchor="start">{dateLabel(reports[0].created_at)}</text>
    {reports.length > 1 && <text className="history-tick" x={WIDTH - PLOT.right} y={HEIGHT - 18} textAnchor="end">{dateLabel(reports[reports.length - 1].created_at)}</text>}
    <text className="history-axis-label" x={WIDTH / 2} y={HEIGHT - 3} textAnchor="middle">Saved run date · lp/mm</text>
  </svg>
}

export default function ResolutionHistory({ userId, profileId, selectedId }) {
  const [reports, setReports] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    supabase.from('characterization_reports')
      .select('id,created_at,lp_per_mm')
      .eq('user_id', userId)
      .eq('profile_id', profileId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(100)
      .then(({ data, error: loadError }) => {
        if (!active) return
        if (loadError) setError(loadError.message)
        else setReports((data || []).map((report) => ({ ...report, lp_per_mm: Number(report.lp_per_mm) }))
          .filter((report) => Number.isFinite(report.lp_per_mm) && report.lp_per_mm > 0 && Number.isFinite(new Date(report.created_at).getTime()))
          .reverse())
        setLoading(false)
      })
    return () => { active = false }
  }, [userId, profileId])

  const latest = reports[reports.length - 1]
  const previous = reports[reports.length - 2]
  const change = latest && previous ? latest.lp_per_mm - previous.lp_per_mm : null

  return <section className="resolution-history" aria-label="Resolution history">
    <h3>Resolution history</h3>
    {loading ? <p>Loading saved runs…</p> : error ? <p role="alert">Could not load history: {error}</p> : reports.length ? <>
      <div className="history-summary"><span>Latest <strong>{latest.lp_per_mm.toFixed(3)} lp/mm</strong></span>{change !== null && <span>Since previous <strong>{change > 0 ? '+' : ''}{change.toFixed(3)} lp/mm</strong></span>}</div>
      <div className="history-chart"><HistoryPlot reports={reports} selectedId={selectedId} /></div>
      <p>Most recent {reports.length} saved {reports.length === 1 ? 'run' : 'runs'} for this microscope.</p>
    </> : <p>No saved runs for this microscope.</p>}
  </section>
}
