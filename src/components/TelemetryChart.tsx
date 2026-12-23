import { useState } from 'react';
import type { SensorReading } from '../lib/types';

interface TelemetryChartProps {
  readings: SensorReading[];
  luxThreshold: number;
}

function formatShortTime(reading: SensorReading): string {
  const ts = reading.createdAt;
  if (!ts || typeof ts.toDate !== 'function') return 'Now';
  const date = ts.toDate();
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function TelemetryChart({ readings, luxThreshold }: TelemetryChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const ordered = [...readings].reverse().slice(-24);

  if (ordered.length === 0) {
    return (
      <div className="h-64 flex flex-col items-center justify-center border border-dashed border-slate-200 rounded-lg bg-slate-50/60 px-6 text-center">
        <p className="text-sm font-medium text-slate-700">
          No sensor readings logged yet
        </p>
        <p className="mt-1 text-xs text-slate-500 max-w-md">
          Sign in and log a PIR motion or LDR light reading to visualize the ambient lux curve and motion trigger markers against your {luxThreshold} lux threshold.
        </p>
      </div>
    );
  }

  const width = 760;
  const height = 250;
  const padLeft = 48;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxDataLux = Math.max(...ordered.map((r) => r.lux), luxThreshold * 1.4, 200);
  const yMax = Math.ceil(maxDataLux / 50) * 50;

  const xFor = (idx: number) =>
    ordered.length === 1
      ? padLeft + plotW / 2
      : padLeft + (idx / (ordered.length - 1)) * plotW;

  const yFor = (lux: number) => padTop + plotH - (Math.min(lux, yMax) / yMax) * plotH;

  const thresholdY = yFor(luxThreshold);

  const linePath = ordered
    .map((r, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(r.lux).toFixed(1)}`)
    .join(' ');

  const areaPath =
    ordered.length > 1
      ? `${linePath} L ${xFor(ordered.length - 1).toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${xFor(0).toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : '';

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(yMax * t));
  const hovered = hoveredIdx !== null ? ordered[hoveredIdx] : null;

  return (
    <div className="relative">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-[#0F766E] inline-block" aria-hidden="true" />
            <span>LDR Light (lux)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 border-t border-dashed border-[#D97706] inline-block" aria-hidden="true" />
            <span>Low-light cutoff ({luxThreshold} lux)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#DC2626] inline-block" aria-hidden="true" />
            <span>Low-light motion</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#0F766E] inline-block" aria-hidden="true" />
            <span>Daylight motion</span>
          </span>
        </div>
        {hovered && (
          <div className="font-mono tabular-nums text-xs text-slate-800">
            {hovered.deviceName} · {hovered.lux} lux · ADC {hovered.rawAdc} ·{' '}
            {hovered.pirMotion ? 'Motion detected' : 'Idle'}
          </div>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[520px] h-auto"
          role="img"
          aria-label="Ambient light lux curve with low-light threshold and PIR motion markers"
        >
          {/* Low-light danger band below threshold */}
          <rect
            x={padLeft}
            y={Math.max(padTop, thresholdY)}
            width={plotW}
            height={Math.max(0, padTop + plotH - Math.max(padTop, thresholdY))}
            fill="#FEF3C7"
            fillOpacity={0.45}
          />

          {/* Horizontal gridlines & Y ticks */}
          {yTicks.map((val) => {
            const y = yFor(val);
            return (
              <g key={val}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={padLeft + plotW}
                  y2={y}
                  stroke="#E2E8F0"
                  strokeWidth={1}
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-500 text-[10px] font-mono"
                >
                  {val}
                </text>
              </g>
            );
          })}

          {/* Threshold reference line */}
          <line
            x1={padLeft}
            y1={thresholdY}
            x2={padLeft + plotW}
            y2={thresholdY}
            stroke="#D97706"
            strokeWidth={1.5}
            strokeDasharray="5 4"
          />

          {/* Area & Line */}
          {areaPath && (
            <path d={areaPath} fill="#0F766E" fillOpacity={0.07} />
          )}
          <path
            d={linePath}
            fill="none"
            stroke="#0F766E"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />

          {/* Data Points */}
          {ordered.map((r, i) => {
            const cx = xFor(i);
            const cy = yFor(r.lux);
            const isAlert = r.triggerCondition === 'low_light_motion';
            const isDayMotion = r.triggerCondition === 'daylight_motion';
            const radius = isAlert ? 5 : isDayMotion ? 4.5 : hoveredIdx === i ? 4.5 : 3;
            const fill = isAlert ? '#DC2626' : isDayMotion ? '#0F766E' : '#FFFFFF';
            const stroke = isAlert ? '#991B1B' : isDayMotion ? '#0F766E' : '#64748B';

            return (
              <g
                key={r.id}
                onMouseEnter={() => setHoveredIdx(i)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                <circle cx={cx} cy={cy} r={12} fill="transparent" />
                <circle
                  cx={cx}
                  cy={cy}
                  r={radius}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={1.75}
                />
              </g>
            );
          })}

          {/* X-axis sparse timestamps */}
          {ordered.map((r, i) => {
            const step = Math.max(1, Math.floor(ordered.length / 5));
            if (i !== 0 && i !== ordered.length - 1 && i % step !== 0) return null;
            return (
              <text
                key={`label-${r.id}`}
                x={xFor(i)}
                y={height - 10}
                textAnchor="middle"
                className="fill-slate-500 text-[10px] font-mono"
              >
                {formatShortTime(r)}
              </text>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
