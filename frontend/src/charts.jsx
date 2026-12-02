import { useEffect, useRef } from 'react'
import {
  BarController,
  BarElement,
  BubbleController,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Title,
  Tooltip
} from 'chart.js'
import { useTheme } from './theme.jsx'

ChartJS.register(
  BarController,
  BarElement,
  BubbleController,
  CategoryScale,
  LinearScale,
  LineElement,
  PointElement,
  Title,
  Tooltip,
  Legend
)

ChartJS.defaults.font.family =
  '"Inter Variable", Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif'
ChartJS.defaults.font.size = 10.5
ChartJS.defaults.plugins.tooltip.padding = 10
ChartJS.defaults.plugins.tooltip.cornerRadius = 6
ChartJS.defaults.plugins.tooltip.titleFont = { weight: '600', size: 11 }
ChartJS.defaults.plugins.tooltip.bodyFont = { size: 11 }
ChartJS.defaults.plugins.legend.labels.boxWidth = 8
ChartJS.defaults.plugins.legend.labels.boxHeight = 8
ChartJS.defaults.plugins.legend.labels.usePointStyle = true
ChartJS.defaults.plugins.legend.labels.padding = 14

function applyTheme(dark) {
  ChartJS.defaults.color = dark ? '#a1a1aa' : '#71717a'
  ChartJS.defaults.borderColor = dark ? 'rgba(255, 255, 255, 0.07)' : 'rgba(24, 24, 27, 0.07)'
  const tooltip = ChartJS.defaults.plugins.tooltip
  tooltip.backgroundColor = dark ? 'rgba(24, 24, 27, 0.96)' : 'rgba(24, 24, 27, 0.92)'
  tooltip.borderColor = dark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(255, 255, 255, 0.08)'
  tooltip.borderWidth = 1
  tooltip.titleColor = '#fafafa'
  tooltip.bodyColor = '#e4e4e7'
}

// Draws horizontal error bars for a horizontal bar chart.
// dataset.errors can be a number (symmetric) or [minus, plus].
const errorBars = {
  id: 'errorBars',
  afterDatasetsDraw(chart) {
    const dataset = chart.data.datasets?.[0]
    if (!dataset?.errors) return
    const meta = chart.getDatasetMeta(0)
    const scale = chart.scales.x
    if (!scale) return
    const { ctx } = chart
    const pixelPerUnit = Math.abs(scale.getPixelForValue(1) - scale.getPixelForValue(0))
    ctx.save()
    ctx.strokeStyle = chart.options.color || '#71717a'
    ctx.lineWidth = 1.25
    ctx.lineCap = 'round'
    meta.data.forEach((element, index) => {
      const error = dataset.errors[index]
      if (error === undefined || error === null) return
      const [minus, plus] = Array.isArray(error) ? error : [error, error]
      const left = element.x - minus * pixelPerUnit
      const right = element.x + plus * pixelPerUnit
      const y = element.y
      ctx.beginPath()
      ctx.moveTo(left, y)
      ctx.lineTo(right, y)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(left, y - 3.5)
      ctx.lineTo(left, y + 3.5)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(right, y - 3.5)
      ctx.lineTo(right, y + 3.5)
      ctx.stroke()
    })
    ctx.restore()
  }
}

ChartJS.register(errorBars)

export function ChartBox({ config, height = 300 }) {
  const canvasRef = useRef(null)
  const { dark } = useTheme()

  useEffect(() => {
    if (!canvasRef.current || !config) return undefined
    applyTheme(dark)
    const chart = new ChartJS(canvasRef.current, config)
    return () => chart.destroy()
  }, [config, dark])

  return (
    <div className="relative w-full" style={{ height }}>
      <canvas ref={canvasRef} />
    </div>
  )
}

export function horizontalBarConfig({ labels, values, errors, colors, onClick, unit = '%', labelFormatter }) {
  const finite = values.filter((value) => Number.isFinite(value))
  const lowest = finite.length ? Math.max(0, Math.min(...finite) - 6) : 0
  return {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          data: values,
          backgroundColor: colors,
          hoverBackgroundColor: colors,
          borderRadius: 4,
          barThickness: 13,
          errors
        }
      ]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 220 },
      layout: { padding: { right: 24, left: 2 } },
      scales: {
        x: {
          min: lowest,
          grid: { drawTicks: false },
          border: { display: false },
          ticks: { padding: 6, callback: (value) => `${value}${unit}` }
        },
        y: {
          grid: { display: false },
          border: { display: false },
          ticks: {
            autoSkip: false,
            font: { size: 9.5 },
            padding: 8,
            callback(value) {
              const label = this.getLabelForValue(value)
              return labelFormatter ? labelFormatter(label) : label
            }
          }
        }
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (context) => {
              const error = errors?.[context.dataIndex]
              const suffix = error
                ? `  ± ${(Array.isArray(error) ? (error[0] + error[1]) / 2 : error).toFixed(2)}`
                : ''
              return ` ${context.parsed.x.toFixed(2)}${unit}${suffix}`
            }
          }
        }
      },
      onClick: (event, elements) => {
        if (elements.length && onClick) onClick(labels[elements[0].index])
      },
      onHover: (event, elements) => {
        event.native.target.style.cursor = elements.length && onClick ? 'pointer' : 'default'
      }
    }
  }
}

export function simpleBarConfig({ labels, values, colors, yTitle, onClick, tooltipSuffix = '' }) {
  return {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          data: values,
          backgroundColor: colors,
          borderRadius: 5,
          maxBarThickness: 44
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 220 },
      scales: {
        y: {
          beginAtZero: false,
          suggestedMin: Math.max(0, Math.min(...values) - 2.5),
          grid: { drawTicks: false },
          border: { display: false },
          title: yTitle ? { display: true, text: yTitle, font: { size: 10 } } : undefined,
          ticks: { padding: 6, callback: (value) => `${value}%` }
        },
        x: { grid: { display: false }, border: { display: false } }
      },
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: (c) => ` ${c.parsed.y.toFixed(2)}%${tooltipSuffix}` } }
      },
      onClick: (event, elements) => {
        if (elements.length && onClick) onClick(labels[elements[0].index])
      }
    }
  }
}

export function groupedBarConfig({ labels, datasets, yTitle, percentage = true }) {
  return {
    type: 'bar',
    data: {
      labels,
      datasets: datasets.map((dataset) => ({
        ...dataset,
        borderRadius: 3,
        maxBarThickness: 24
      }))
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 220 },
      scales: {
        y: {
          beginAtZero: true,
          grid: { drawTicks: false },
          border: { display: false },
          title: yTitle ? { display: true, text: yTitle, font: { size: 10 } } : undefined,
          ticks: percentage ? { padding: 6, callback: (value) => `${value}%` } : { padding: 6 }
        },
        x: { grid: { display: false }, border: { display: false }, ticks: { padding: 4 } }
      },
      plugins: {
        legend: { position: 'bottom', labels: { padding: 14 } },
        tooltip: { displayColors: true }
      }
    }
  }
}

export function stackedBarConfig({ labels, datasets }) {
  return {
    type: 'bar',
    data: { labels, datasets: datasets.map((dataset) => ({ ...dataset, borderRadius: 2 })) },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 220 },
      scales: {
        x: { stacked: true, grid: { display: false }, border: { display: false } },
        y: {
          stacked: true,
          beginAtZero: true,
          max: 1,
          grid: { drawTicks: false },
          border: { display: false },
          ticks: { padding: 6, callback: (value) => `${Math.round(value * 100)}%` }
        }
      },
      plugins: {
        legend: { position: 'bottom', labels: { padding: 14 } },
        tooltip: {
          callbacks: {
            label: (context) => ` ${context.dataset.label}: ${(context.parsed.y * 100).toFixed(1)}%`
          }
        }
      }
    }
  }
}

export function bubbleConfig(points, onClick, axis = {}) {
  const xTitle = axis.x ?? 'Training time (min)'
  const yTitle = axis.y ?? 'CV accuracy (%)'
  return {
    type: 'bubble',
    data: {
      datasets: [
        {
          data: points.map((point) => ({
            x: point.x,
            y: point.y,
            r: point.r,
            name: point.name,
            type: point.type
          })),
          backgroundColor: points.map((point) => `${point.color}99`),
          borderColor: points.map((point) => point.color),
          borderWidth: 1.5,
          hoverBorderWidth: 2.5,
          hoverBackgroundColor: points.map((point) => `${point.color}cc`)
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 220 },
      scales: {
        x: {
          grid: { drawTicks: false },
          border: { display: false },
          title: { display: true, text: xTitle, font: { size: 10 } },
          ticks: { padding: 6 }
        },
        y: {
          grid: { drawTicks: false },
          border: { display: false },
          title: { display: true, text: yTitle, font: { size: 10 } },
          ticks: { padding: 6, callback: (value) => `${value}%` }
        }
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            title: (items) => items[0]?.raw?.name ?? '',
            label: (context) =>
              `CV ${context.raw.y.toFixed(2)}% · ${context.raw.x.toFixed(1)} min · ${context.raw.type}`
          }
        }
      },
      onClick: (event, elements) => {
        if (elements.length && onClick) onClick(points[elements[0].index].name)
      },
      onHover: (event, elements) => {
        event.native.target.style.cursor = elements.length && onClick ? 'pointer' : 'default'
      }
    }
  }
}
