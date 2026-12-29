import { useMemo, useState } from 'react';
import { calculatePlotPlan, formatArea } from '../lib/sceneLogic';
import type { MeasurementUnit, PlotPlanInput } from '../types/scene';

interface PlotPlannerViewProps {
  unit: MeasurementUnit;
  onCreateLivingFromPlan: (areaSqm: number) => void;
}

export function PlotPlannerView({ unit, onCreateLivingFromPlan }: PlotPlannerViewProps) {
  const [input, setInput] = useState<PlotPlanInput>({
    plotWidth: 12,
    plotLength: 18,
    frontSetback: 3.0,
    sideSetback: 1.5,
    rearSetback: 2.0,
    floors: 2,
    bedrooms: 3,
    bathrooms: 3,
    includeStudy: true,
    includeDining: true,
  });

  const plan = useMemo(() => calculatePlotPlan(input), [input]);

  const update = <K extends keyof PlotPlanInput>(key: K, value: PlotPlanInput[K]) => {
    setInput((prev) => ({ ...prev, [key]: value }));
  };

  // Scale plot diagram nicely into 320x260 viewBox
  const maxDim = Math.max(input.plotWidth, input.plotLength, 1);
  const scale = 190 / maxDim;
  const drawW = input.plotWidth * scale;
  const drawL = input.plotLength * scale;
  const ox = (320 - drawW) / 2;
  const oy = (260 - drawL) / 2;

  const bX = ox + input.sideSetback * scale;
  const bY = oy + input.rearSetback * scale;
  const bW = Math.max(0, (input.plotWidth - input.sideSetback * 2) * scale);
  const bL = Math.max(0, (input.plotLength - input.frontSetback - input.rearSetback) * scale);

  const livingAllocation = plan.allocations.find((a) => a.name === 'Living Pavilion');

  return (
    <main className="mx-auto max-w-[1440px] px-5 py-12 sm:px-8 lg:py-16">
      <div className="mb-10 border-b border-[#E0DAD0] pb-8 dark:border-[#322F29]">
        <p className="text-xs font-medium text-[#8A7152] dark:text-[#B59C7A]">
          Conceptual Planning · Not an approved architectural drawing
        </p>
        <h1 className="mt-2 font-display text-4xl font-medium tracking-tight text-[#1C1B19] dark:text-[#F2EFE9] sm:text-5xl">
          Plot-based space program
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#5F5B53] dark:text-[#A6A096]">
          Test site dimensions, setbacks, and floor counts to estimate conceptual built-up area and room allocations before opening a 3D room study.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Controls */}
        <section className="space-y-5 border border-[#E0DAD0] bg-white p-6 dark:border-[#322F29] dark:bg-[#1B1A17] lg:col-span-4">
          <h2 className="font-display text-2xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
            Site parameters
          </h2>

          <div className="grid grid-cols-2 gap-4">
            <label className="text-xs font-medium text-[#5F5B53] dark:text-[#A6A096]">
              Plot width (m)
              <input
                type="number"
                min="6"
                max="50"
                step="0.5"
                value={input.plotWidth}
                onChange={(e) => update('plotWidth', Number(e.target.value))}
                className="mt-1.5 w-full rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] px-3 py-2 font-mono text-sm tabular-nums text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
              />
            </label>
            <label className="text-xs font-medium text-[#5F5B53] dark:text-[#A6A096]">
              Plot length (m)
              <input
                type="number"
                min="8"
                max="60"
                step="0.5"
                value={input.plotLength}
                onChange={(e) => update('plotLength', Number(e.target.value))}
                className="mt-1.5 w-full rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] px-3 py-2 font-mono text-sm tabular-nums text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
              />
            </label>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <label className="text-xs font-medium text-[#5F5B53] dark:text-[#A6A096]">
              Front (m)
              <input
                type="number"
                min="0"
                max="15"
                step="0.5"
                value={input.frontSetback}
                onChange={(e) => update('frontSetback', Number(e.target.value))}
                className="mt-1.5 w-full rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] px-2.5 py-2 font-mono text-sm tabular-nums text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
              />
            </label>
            <label className="text-xs font-medium text-[#5F5B53] dark:text-[#A6A096]">
              Side (m)
              <input
                type="number"
                min="0"
                max="10"
                step="0.5"
                value={input.sideSetback}
                onChange={(e) => update('sideSetback', Number(e.target.value))}
                className="mt-1.5 w-full rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] px-2.5 py-2 font-mono text-sm tabular-nums text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
              />
            </label>
            <label className="text-xs font-medium text-[#5F5B53] dark:text-[#A6A096]">
              Rear (m)
              <input
                type="number"
                min="0"
                max="12"
                step="0.5"
                value={input.rearSetback}
                onChange={(e) => update('rearSetback', Number(e.target.value))}
                className="mt-1.5 w-full rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] px-2.5 py-2 font-mono text-sm tabular-nums text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
              />
            </label>
          </div>

          <div className="grid grid-cols-3 gap-3 border-t border-[#EFECE6] pt-4 dark:border-[#2A2823]">
            <label className="text-xs font-medium text-[#5F5B53] dark:text-[#A6A096]">
              Floors
              <select
                value={input.floors}
                onChange={(e) => update('floors', Number(e.target.value))}
                className="mt-1.5 w-full rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] px-2 py-2 text-sm text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
              >
                {[1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-[#5F5B53] dark:text-[#A6A096]">
              Bedrooms
              <select
                value={input.bedrooms}
                onChange={(e) => update('bedrooms', Number(e.target.value))}
                className="mt-1.5 w-full rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] px-2 py-2 text-sm text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
              >
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-[#5F5B53] dark:text-[#A6A096]">
              Baths
              <select
                value={input.bathrooms}
                onChange={(e) => update('bathrooms', Number(e.target.value))}
                className="mt-1.5 w-full rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] px-2 py-2 text-sm text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
              >
                {[1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex flex-col gap-2 pt-1 text-xs text-[#1C1B19] dark:text-[#F2EFE9]">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={input.includeDining}
                onChange={(e) => update('includeDining', e.target.checked)}
                className="accent-[#565A42]"
              />
              Include dedicated dining hall
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={input.includeStudy}
                onChange={(e) => update('includeStudy', e.target.checked)}
                className="accent-[#565A42]"
              />
              Include home office / study
            </label>
          </div>
        </section>

        {/* Footprint diagram & summary */}
        <section className="flex flex-col gap-6 lg:col-span-8">
          <div className="grid grid-cols-2 gap-px border border-[#E0DAD0] bg-[#E0DAD0] dark:border-[#322F29] dark:bg-[#322F29] sm:grid-cols-4">
            {[
              { label: 'Plot area', value: formatArea(plan.plotAreaSqm, unit) },
              { label: 'Ground footprint', value: formatArea(plan.groundFootprintSqm, unit) },
              { label: 'Total built-up', value: formatArea(plan.totalBuiltUpSqm, unit) },
              { label: 'Est. FAR / FSI', value: plan.estimatedFar.toFixed(2) },
            ].map((stat) => (
              <div key={stat.label} className="bg-white p-4 dark:bg-[#1B1A17]">
                <p className="text-xs text-[#5F5B53] dark:text-[#A6A096]">{stat.label}</p>
                <p className="mt-1 font-mono text-lg font-medium text-[#1C1B19] tabular-nums dark:text-[#F2EFE9]">
                  {stat.value}
                </p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {/* SVG Footprint Diagram */}
            <div className="flex flex-col border border-[#E0DAD0] bg-white p-6 dark:border-[#322F29] dark:bg-[#1B1A17]">
              <h3 className="font-display text-xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                Buildable envelope
              </h3>
              <p className="mt-0.5 text-xs text-[#5F5B53] dark:text-[#A6A096]">
                Coverage {plan.coveragePercent}% · {plan.buildableWidth} m × {plan.buildableLength} m
              </p>
              <svg viewBox="0 0 320 260" className="mt-4 w-full bg-[#F6F4F0] dark:bg-[#131311]">
                <rect
                  x={ox}
                  y={oy}
                  width={drawW}
                  height={drawL}
                  fill="none"
                  stroke="#8A7152"
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                />
                {plan.valid && (
                  <rect
                    x={bX}
                    y={bY}
                    width={bW}
                    height={bL}
                    fill="#565A42"
                    fillOpacity="0.18"
                    stroke="#565A42"
                    strokeWidth="2"
                  />
                )}
                <text
                  x="160"
                  y={oy + drawL + 16}
                  textAnchor="middle"
                  className="fill-[#5F5B53] dark:fill-[#A6A096]"
                  fontSize="10"
                >
                  Front road edge ({input.plotWidth} m)
                </text>
              </svg>
              {plan.warning && (
                <p className="mt-3 text-xs text-[#9A3A31] dark:text-[#E07B72]">{plan.warning}</p>
              )}
            </div>

            {/* Room Program Table */}
            <div className="flex flex-col border border-[#E0DAD0] bg-white p-6 dark:border-[#322F29] dark:bg-[#1B1A17]">
              <h3 className="font-display text-xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                Conceptual room schedule
              </h3>
              <div className="mt-4 flex-1 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E0DAD0] text-[#5F5B53] dark:border-[#322F29] dark:text-[#A6A096]">
                      <th className="pb-2 font-medium">Space</th>
                      <th className="pb-2 font-medium">Floor</th>
                      <th className="pb-2 text-right font-medium">Est. Area</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE6] dark:divide-[#26241F]">
                    {plan.allocations.map((room) => (
                      <tr key={room.name}>
                        <td className="py-2 text-[#1C1B19] dark:text-[#F2EFE9]">{room.name}</td>
                        <td className="py-2 text-[#5F5B53] tabular-nums dark:text-[#A6A096]">L{room.floor}</td>
                        <td className="py-2 text-right font-mono text-[#1C1B19] tabular-nums dark:text-[#F2EFE9]">
                          {formatArea(room.areaSqm, unit)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {plan.valid && livingAllocation && (
                <button
                  type="button"
                  onClick={() => onCreateLivingFromPlan(livingAllocation.areaSqm)}
                  className="mt-5 w-full rounded-sm bg-[#1C1B19] px-4 py-2.5 text-xs font-medium text-[#F6F4F0] transition-colors hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] dark:hover:bg-[#B59C7A] cursor-pointer"
                >
                  Open {formatArea(livingAllocation.areaSqm, unit)} living pavilion in 3D
                </button>
              )}
            </div>
          </div>

          <p className="text-xs text-[#5F5B53] dark:text-[#A6A096]">
            Disclaimer: Estimates are conceptual planning guidelines only and do not reflect municipal zoning, structural engineering, ventilation, or approved architectural drawings.
          </p>
        </section>
      </div>
    </main>
  );
}
