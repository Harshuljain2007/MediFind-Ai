interface BarDatum {
  label: string;
  value: number;
  sublabel?: string;
}

interface AnalyticsBarChartProps {
  title: string;
  subtitle?: string;
  data: BarDatum[];
  accentColor?: string;
  emptyText?: string;
}

export function AnalyticsBarChart({
  title,
  subtitle,
  data,
  accentColor = '#155EEF',
  emptyText = 'No recorded database entries yet.',
}: AnalyticsBarChartProps) {
  const maxVal = Math.max(...data.map((d) => d.value), 1);

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5">
      <div className="mb-4">
        <h3 className="font-display text-base font-semibold text-[#172B4D]">{title}</h3>
        {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
      </div>

      {data.length === 0 ? (
        <p className="text-sm text-slate-500 py-6 text-center">{emptyText}</p>
      ) : (
        <div className="space-y-3">
          {data.map((item) => {
            const pct = Math.max(Math.round((item.value / maxVal) * 100), 4);
            return (
              <div key={item.label} className="space-y-1">
                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className="font-medium text-[#172B4D] truncate">{item.label}</span>
                  <span className="font-mono font-semibold text-slate-700 tabular-nums shrink-0">
                    {item.value}
                    {item.sublabel ? ` ${item.sublabel}` : ''}
                  </span>
                </div>
                <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-200"
                    style={{ width: `${pct}%`, backgroundColor: accentColor }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
