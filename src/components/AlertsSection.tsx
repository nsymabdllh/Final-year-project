import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { AlertEvent, AlertStatus } from '../lib/types';

interface AlertsSectionProps {
  isAuthenticated: boolean;
  onSignIn: () => void;
  alerts: AlertEvent[];
  onUpdateStatus: (alertId: string, nextStatus: AlertStatus) => Promise<void>;
  onDeleteAlert: (alertId: string) => Promise<void>;
}

type StatusFilter = 'all' | AlertStatus;

function formatTimestamp(ts?: AlertEvent['createdAt']): string {
  if (!ts || typeof ts.toDate !== 'function') return 'Just now';
  return ts.toDate().toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function severityClass(sev: AlertEvent['severity']): string {
  if (sev === 'critical' || sev === 'high') return 'text-[#DC2626] font-medium';
  if (sev === 'medium') return 'text-[#D97706] font-medium';
  return 'text-slate-600';
}

export function AlertsSection({
  isAuthenticated,
  onSignIn,
  alerts,
  onUpdateStatus,
  onDeleteAlert,
}: AlertsSectionProps) {
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  if (!isAuthenticated) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-2xl mx-auto">
        <h2 className="text-xl font-semibold text-slate-900">
          Sign in to inspect AI alerts
        </h2>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          View low-light motion alerts evaluated by your n8n AI Agent node, review drafted email/chat payloads, and acknowledge or resolve incidents.
        </p>
        <button
          type="button"
          onClick={onSignIn}
          className="mt-6 px-5 py-2.5 text-sm font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] transition-colors cursor-pointer whitespace-nowrap"
        >
          Sign in with Google
        </button>
      </div>
    );
  }

  const filtered = alerts.filter((a) => filter === 'all' || a.status === filter);
  const counts = {
    all: alerts.length,
    open: alerts.filter((a) => a.status === 'open').length,
    acknowledged: alerts.filter((a) => a.status === 'acknowledged').length,
    resolved: alerts.filter((a) => a.status === 'resolved').length,
  };

  async function handleStatus(alertId: string, nextStatus: AlertStatus) {
    setBusyId(alertId);
    try {
      await onUpdateStatus(alertId, nextStatus);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(
            [
              ['all', `All (${counts.all})`],
              ['open', `Open (${counts.open})`],
              ['acknowledged', `Acknowledged (${counts.acknowledged})`],
              ['resolved', `Resolved (${counts.resolved})`],
            ] as Array<[StatusFilter, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === key
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-500">
          Resolved alerts are locked in Firestore for audit integrity.
        </p>
      </section>

      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <p className="text-sm font-medium text-slate-700">
            No alerts in this view
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Log a PIR motion event under low-light conditions in Live Telemetry to trigger an AI Agent evaluation and populate this log.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((alert) => (
            <article
              key={alert.id}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className={`capitalize ${severityClass(alert.severity)}`}>
                      {alert.severity} severity
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {alert.lux} lux
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {alert.confidence}% confidence
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatTimestamp(alert.createdAt)}
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-slate-900">
                    {alert.emailSubject || `${alert.deviceName} — Low-Light Motion`}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {alert.deviceName} · {alert.location} · Channels:{' '}
                    {alert.channelsDispatched.length > 0
                      ? alert.channelsDispatched.join(', ')
                      : 'none'}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {alert.status === 'open' && (
                    <button
                      type="button"
                      disabled={busyId === alert.id}
                      onClick={() => void handleStatus(alert.id, 'acknowledged')}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                    >
                      Acknowledge
                    </button>
                  )}
                  {alert.status !== 'resolved' ? (
                    <button
                      type="button"
                      disabled={busyId === alert.id}
                      onClick={() => void handleStatus(alert.id, 'resolved')}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                    >
                      Resolve
                    </button>
                  ) : (
                    <span className="text-xs font-medium text-[#16A34A] px-2">
                      Resolved
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => void onDeleteAlert(alert.id)}
                    aria-label="Delete alert"
                    className="p-1.5 text-slate-400 hover:text-[#DC2626] transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <p className="text-sm text-slate-700 leading-relaxed">
                {alert.aiSummary}
              </p>

              {alert.chatMessage && (
                <div className="pt-3 border-t border-slate-100 text-xs text-slate-600">
                  <span className="font-medium text-slate-800">Chat payload: </span>
                  {alert.chatMessage}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
