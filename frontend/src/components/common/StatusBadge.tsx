const TONE_CLASSES: Record<string, string> = {
  urgent: 'bg-red-50 text-red-700 border-red-200',
  high: 'bg-amber-50 text-amber-800 border-amber-200',
  medium: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  low: 'bg-slate-100 text-slate-700 border-slate-200',
  completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  edited: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  confirmed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  ai_possibility: 'bg-amber-50 text-amber-800 border-amber-200',
  recommendation: 'bg-sky-50 text-sky-700 border-sky-200',
  awaiting_approval: 'bg-amber-50 text-amber-800 border-amber-200',
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
  failed: 'bg-red-50 text-red-700 border-red-200',
  rejected: 'bg-red-50 text-red-700 border-red-200',
  running: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  in_progress: 'bg-indigo-50 text-indigo-700 border-indigo-200',
};

const LABEL_MAP: Record<string, string> = {
  ai_possibility: 'AI Possibility',
  confirmed: 'Confirmed Fact',
  recommendation: 'Recommendation',
  awaiting_approval: 'Awaiting Approval',
  in_progress: 'In Progress',
  converted_to_task: 'Converted to Task',
  todo: 'To Do',
};

export function StatusBadge({ value }: { value: string }) {
  const classes = TONE_CLASSES[value] ?? 'bg-slate-100 text-slate-700 border-slate-200';
  const label = LABEL_MAP[value] ?? value.replace(/_/g, ' ');
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${classes}`}
    >
      {label}
    </span>
  );
}
