export const demandSeries = [
  { key: 'observed', label: 'Pedidos observados', color: '#26553d', line: 'solid', dash: [] },
  { key: 'baseline', label: 'Baseline', color: '#925010', line: 'dashed', dash: [6, 4] },
  { key: 'ridge', label: 'Ridge', color: '#24588b', line: 'dotted', dash: [2, 3] },
]

export function drawDemandChart(canvas, rows, maximum, selected, formatDay) {
  const { width, height } = canvas.getBoundingClientRect()
  if (!width || !height) return
  const scale = window.devicePixelRatio || 1
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const styles = getComputedStyle(canvas)
  const border = styles.getPropertyValue('--console-border').trim()
  const muted = styles.getPropertyValue('--console-muted').trim()
  const left = 26
  const right = width - 22
  const top = 12
  const bottom = height - 28
  const step = Math.max(5, Math.ceil(maximum / 25) * 5)
  const ceiling = Math.max(step, Math.ceil(maximum / step) * step)
  const x = (index) => left + (right - left) * index / Math.max(1, rows.length - 1)
  const y = (value) => bottom - (bottom - top) * value / ceiling

  ctx.scale(scale, scale)
  ctx.font = `12px ${styles.fontFamily}`
  ctx.fillStyle = muted
  ctx.strokeStyle = border
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  for (let value = 0; value <= ceiling; value += step) {
    ctx.beginPath()
    ctx.moveTo(left, y(value))
    ctx.lineTo(right, y(value))
    ctx.stroke()
    ctx.fillText(value, left - 6, y(value))
  }
  ctx.textAlign = 'center'
  rows.forEach(({ dateTime }, index) => {
    if (dateTime.slice(11, 16) === '00:00') ctx.fillText(formatDay.format(new Date(dateTime)), x(index), bottom + 15)
  })

  ctx.strokeStyle = muted
  ctx.setLineDash([3, 3])
  ctx.beginPath()
  ctx.moveTo(x(selected), top)
  ctx.lineTo(x(selected), bottom)
  ctx.stroke()

  ctx.lineJoin = 'round'
  for (const { key, color, dash } of demandSeries) {
    ctx.strokeStyle = color
    ctx.lineWidth = 1.65
    ctx.setLineDash(dash)
    ctx.beginPath()
    rows.forEach((row, index) => {
      if (index === 0) ctx.moveTo(x(index), y(row[key]))
      else ctx.lineTo(x(index), y(row[key]))
    })
    ctx.stroke()
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x(selected), y(rows[selected][key]), 3, 0, 2 * Math.PI)
    ctx.fill()
  }
}
