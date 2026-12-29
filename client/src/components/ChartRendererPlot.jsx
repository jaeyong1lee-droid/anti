import React from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer
} from 'recharts';
import { LatexRenderer } from './LatexRenderer';

// Custom Tooltip with KaTeX support via LatexRenderer
const CustomTooltip = ({ active, payload, label }) => {
  if (active && payload && payload.length) {
    const labelStr = label !== undefined && label !== null ? String(label) : '';
    const labelHasMath = labelStr.includes('$') || labelStr.includes('\\');
    return (
      <div className="bg-slate-900 border border-slate-700/60 p-2 sm:p-3 rounded-lg shadow-xl text-slate-200">
        <div className="text-[9px] sm:text-[11px] font-bold mb-1.5 border-b border-slate-700/60 pb-1">
          {labelHasMath ? <LatexRenderer text={labelStr} forceInline={true} /> : <span>{labelStr}</span>}
        </div>
        {payload.map((entry, index) => {
          const nameStr = entry?.name !== undefined && entry?.name !== null ? String(entry.name) : '';
          return (
            <div key={index} className="flex items-center gap-1.5 text-[9px] sm:text-[11px] font-semibold" style={{ color: entry.color }}>
              <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full" style={{ backgroundColor: entry.color }}></span>
              <LatexRenderer text={nameStr} forceInline={true} />: <span className="font-mono ml-1 font-bold">{entry.value}</span>
            </div>
          );
        })}
      </div>
    );
  }
  return null;
};

// Custom Legend to support KaTeX via LatexRenderer
const CustomLegend = (props) => {
  const { payload } = props;
  if (!Array.isArray(payload)) return null;

  return (
    <ul className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 mt-2.5 w-full px-2">
      {payload.map((entry, index) => (
        <li key={`item-${index}`} className="flex items-center gap-1.5 text-[9.5px] sm:text-xs font-bold text-slate-300">
          <span className="block w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full" style={{ backgroundColor: entry.color }}></span>
          <LatexRenderer text={String(entry.value ?? '')} forceInline={true} />
        </li>
      ))}
    </ul>
  );
};

const ChartRendererPlot = ({ chartData, plotLines, xAxisLabel, yAxisLabel, compact = false, isMobile = false }) => {
  const CustomTickX = ({ x, y, payload }) => {
    const val = payload?.value !== undefined && payload?.value !== null ? payload.value : '';
    const strVal = String(val);
    const hasMath = strVal.includes('$') || strVal.includes('\\');
    return (
      <g transform={`translate(${x},${y})`}>
        <foreignObject x="-30" y="5" width="60" height="20" style={{ overflow: 'visible' }}>
          <div xmlns="http://www.w3.org/1999/xhtml" className="flex items-start justify-center text-[9px] sm:text-[11px] font-semibold text-slate-400 w-full h-full pt-1 normal-nums">
            {hasMath ? <LatexRenderer text={strVal} forceInline={true} /> : <span>{strVal}</span>}
          </div>
        </foreignObject>
      </g>
    );
  };

  const CustomTickY = ({ x, y, payload }) => {
    const val = payload?.value !== undefined && payload?.value !== null ? payload.value : '';
    const strVal = String(val);
    const hasMath = strVal.includes('$') || strVal.includes('\\');
    return (
      <g transform={`translate(${x},${y})`}>
        <foreignObject x="-50" y="-10" width="45" height="20" style={{ overflow: 'visible' }}>
          <div xmlns="http://www.w3.org/1999/xhtml" className="flex items-center justify-end text-[9px] sm:text-[11px] font-semibold text-slate-400 w-full h-full pr-1 normal-nums">
            {hasMath ? <LatexRenderer text={strVal} forceInline={true} /> : <span>{strVal}</span>}
          </div>
        </foreignObject>
      </g>
    );
  };

  const CustomXAxisLabel = ({ viewBox }) => {
    const { x = 0, y = 0, width = 0 } = viewBox || {};
    return (
      <g>
        <foreignObject x={x} y={y - 35} width={width} height={30} style={{ overflow: 'visible' }}>
          <div xmlns="http://www.w3.org/1999/xhtml" className="flex items-end justify-end text-[10px] sm:text-[12px] font-bold text-slate-400 w-full h-full text-right pr-2 pb-1 normal-nums">
            <LatexRenderer text={xAxisLabel} forceInline={true} />
          </div>
        </foreignObject>
      </g>
    );
  };

  const CustomYAxisLabel = ({ viewBox }) => {
    const { y = 0 } = viewBox || {};
    return (
      <g>
        <foreignObject x={10} y={y - 25} width={250} height={20} style={{ overflow: 'visible' }}>
          <div xmlns="http://www.w3.org/1999/xhtml" className="flex items-center justify-start text-left text-[10px] sm:text-[12px] font-bold text-slate-400 w-full h-full whitespace-nowrap normal-nums">
            <LatexRenderer text={yAxisLabel} forceInline={true} />
          </div>
        </foreignObject>
      </g>
    );
  };

  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={chartData} margin={{ top: compact ? 20 : 30, right: 15, left: 0, bottom: compact ? 5 : 10 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.5} />
        <XAxis
          dataKey="x"
          stroke="#64748b"
          height={compact ? 22 : 25}
          tick={<CustomTickX />}
          label={<CustomXAxisLabel />}
        />
        <YAxis
          stroke="#64748b"
          width={compact ? 48 : 55}
          tick={<CustomTickY />}
          label={<CustomYAxisLabel />}
        />
        <Tooltip content={<CustomTooltip />} />
        <Legend verticalAlign="bottom" align="center" content={<CustomLegend />} />

        {plotLines.map((line, idx) => (
          <Line
            key={idx}
            type="monotone"
            dataKey={line.dataKey}
            name={line.name}
            stroke={line.stroke}
            strokeWidth={isMobile || compact ? 1.8 : 2.5}
            dot={{ r: isMobile || compact ? 1 : 2, strokeWidth: 1, fill: '#0f172a' }}
            activeDot={{ r: isMobile || compact ? 4 : 6, fill: line.stroke, stroke: '#fff', strokeWidth: 1.5 }}
            animationDuration={1500}
            animationEasing="ease-out"
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
};

export default ChartRendererPlot;
