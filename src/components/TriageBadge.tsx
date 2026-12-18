import { AlertOctagon, AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import { AssessmentStatus, TriageLevel } from '../core/types';

interface TriageIndicatorProps {
  level: TriageLevel;
  compact?: boolean;
}

const TRIAGE_STYLE: Record<
  TriageLevel,
  {
    label: string;
    shortLabel: string;
    classes: string;
    Icon: typeof AlertOctagon;
  }
> = {
  [TriageLevel.RED]: {
    label: 'RED – IMMEDIATE REVIEW',
    shortLabel: 'RED · Immediate',
    classes: 'bg-red-50 text-red-800 border-red-200',
    Icon: AlertOctagon,
  },
  [TriageLevel.ORANGE]: {
    label: 'ORANGE – URGENT REVIEW',
    shortLabel: 'ORANGE · Urgent',
    classes: 'bg-amber-50 text-amber-800 border-amber-200',
    Icon: AlertTriangle,
  },
  [TriageLevel.YELLOW]: {
    label: 'YELLOW – PRIORITY REVIEW',
    shortLabel: 'YELLOW · Priority',
    classes: 'bg-yellow-50 text-yellow-800 border-yellow-200',
    Icon: Clock,
  },
  [TriageLevel.GREEN]: {
    label: 'GREEN – ROUTINE REVIEW',
    shortLabel: 'GREEN · Routine',
    classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    Icon: CheckCircle2,
  },
};

export function TriageIndicator({ level, compact = false }: TriageIndicatorProps) {
  const cfg = TRIAGE_STYLE[level] ?? TRIAGE_STYLE[TriageLevel.GREEN];
  const Icon = cfg.Icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-semibold whitespace-nowrap shrink-0 ${cfg.classes}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{compact ? cfg.shortLabel : cfg.label}</span>
    </span>
  );
}

export function formatStatusText(status: AssessmentStatus): string {
  switch (status) {
    case AssessmentStatus.ESCALATED:
      return 'Escalated · Immediate Attention';
    case AssessmentStatus.PENDING_REVIEW:
      return 'Pending Clinician Review';
    case AssessmentStatus.IN_REVIEW:
      return 'Under Clinician Review';
    case AssessmentStatus.REVIEWED:
      return 'Clinician Confirmed';
    default:
      return status;
  }
}
