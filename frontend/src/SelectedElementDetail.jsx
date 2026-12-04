import './SelectedElementDetail.css'

function score(value) {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

export default function SelectedElementDetail({ elements, best }) {
  const selected = elements?.find((element) => element.selected)
    || elements?.find((element) => element.group === best?.group && element.element === best?.element)
  if (!selected) return null

  const vertical = score(selected.vertical?.score)
  const horizontal = score(selected.horizontal?.score)
  const combined = score(selected.contrast_score)
  const difference = vertical !== null && horizontal !== null ? vertical - horizontal : null
  const rows = [
    ['Vertical score', vertical === null ? '—' : vertical.toFixed(3)],
    ['Horizontal score', horizontal === null ? '—' : horizontal.toFixed(3)],
    ['Difference (V − H)', difference === null ? '—' : `${difference > 0 ? '+' : ''}${difference.toFixed(3)}`],
    ['Combined score', combined === null ? '—' : combined.toFixed(3)],
  ]

  return <section className="selected-element" aria-label="Selected element scores">
    <h3>Selected element · G{selected.group} E{selected.element}</h3>
    <dl>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
  </section>
}
