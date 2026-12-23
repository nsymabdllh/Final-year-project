import { useState, type FormEvent } from 'react';
import { Download, KeyRound, ShieldCheck, ShieldX, Trash2, FileText } from 'lucide-react';
import type {
  AccessLog,
  AlertEvent,
  SensorReading,
  WorkflowConfig,
} from '../lib/types';
import { isWithinAllowedWindow, luxToAdc } from '../lib/validation';

interface AccessSectionProps {
  isAuthenticated: boolean;
  onSignIn: () => void;
  accessLogs: AccessLog[];
  readings: SensorReading[];
  alerts: AlertEvent[];
  workflowConfig: WorkflowConfig | null;
  onScanCard: (input: {
    cardUid: string;
    cardHolder: string;
    location: string;
    attemptTime: string;
    allowedStart: string;
    allowedEnd: string;
    pirMotion: boolean;
    lux: number;
    forwardWebhook: boolean;
  }) => Promise<{ ok: boolean; outcome?: 'granted' | 'violation'; message: string }>;
  onDeleteAccessLog: (logId: string) => Promise<void>;
}

type LogFilter = 'all' | 'granted' | 'violation';

function currentTimeHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function formatCreatedAt(ts?: AccessLog['createdAt']): string {
  if (!ts || typeof ts.toDate !== 'function') return 'Just now';
  return ts.toDate().toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AccessSection({
  isAuthenticated,
  onSignIn,
  accessLogs,
  readings,
  alerts,
  workflowConfig,
  onScanCard,
  onDeleteAccessLog,
}: AccessSectionProps) {
  const luxThreshold = workflowConfig?.luxThreshold ?? 120;

  // Allowed time window
  const [allowedStart, setAllowedStart] = useState('08:00');
  const [allowedEnd, setAllowedEnd] = useState('18:00');

  // RFID scan inputs
  const [cardUid, setCardUid] = useState('A4:2B:9C:1F');
  const [cardHolder, setCardHolder] = useState('Alex Rivera');
  const [location, setLocation] = useState('Main Lab Entry');
  const [attemptTime, setAttemptTime] = useState(currentTimeHHMM);
  const [pirMotion, setPirMotion] = useState(true);
  const [lux, setLux] = useState(45);
  const [forwardWebhook, setForwardWebhook] = useState(true);

  const [scanning, setScanning] = useState(false);
  const [lastResult, setLastResult] = useState<{
    ok: boolean;
    outcome?: 'granted' | 'violation';
    message: string;
  } | null>(null);
  const [filter, setFilter] = useState<LogFilter>('all');

  const previewGranted = isWithinAllowedWindow(
    attemptTime || '09:00',
    allowedStart || '08:00',
    allowedEnd || '18:00',
  );

  // Summary report calculations
  const grantedCount = accessLogs.filter((l) => l.outcome === 'granted').length;
  const violationCount = accessLogs.filter((l) => l.outcome === 'violation').length;
  const pirTriggerCount = readings.filter((r) => r.pirMotion).length;
  const lowLightMotionCount = readings.filter(
    (r) => r.triggerCondition === 'low_light_motion',
  ).length;
  const avgLux =
    readings.length > 0
      ? Math.round(readings.reduce((sum, r) => sum + r.lux, 0) / readings.length)
      : 0;
  const minLux = readings.length > 0 ? Math.min(...readings.map((r) => r.lux)) : 0;
  const maxLux = readings.length > 0 ? Math.max(...readings.map((r) => r.lux)) : 0;
  const openAlertCount = alerts.filter((a) => a.status === 'open').length;

  async function handleSubmitScan(e: FormEvent) {
    e.preventDefault();
    setLastResult(null);
    setScanning(true);
    try {
      const res = await onScanCard({
        cardUid,
        cardHolder,
        location,
        attemptTime,
        allowedStart,
        allowedEnd,
        pirMotion,
        lux,
        forwardWebhook,
      });
      setLastResult(res);
    } finally {
      setScanning(false);
    }
  }

  function handleExportCsv() {
    const headers = [
      'Timestamp',
      'Card UID',
      'Cardholder',
      'Location',
      'Attempt Time',
      'Allowed Window',
      'Outcome',
      'PIR Motion',
      'Lux',
      'n8n Triggered',
      'Reason',
    ];
    const rows = accessLogs.map((l) => [
      l.createdAt?.toDate?.()?.toISOString() ?? '',
      l.cardUid,
      l.cardHolder,
      l.location,
      l.attemptTime,
      `${l.allowedStart}-${l.allowedEnd}`,
      l.outcome,
      l.pirMotion ? 'Yes' : 'No',
      String(l.lux),
      l.n8nTriggered ? 'Yes' : 'No',
      l.reason.replace(/"/g, '""'),
    ]);
    const csv = [
      headers.join(','),
      ...rows.map((r) => r.map((v) => `"${v}"`).join(',')),
    ].join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'lumenwatch-access-and-sensor-report.csv';
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function handleExportSummaryReport() {
    const reportLines = [
      'LUMENWATCH — ESP32 ACCESS & ENVIRONMENTAL MONITORING REPORT',
      `Generated: ${new Date().toISOString()}`,
      `Active Allowed Hours: ${allowedStart} - ${allowedEnd}`,
      `Low-Light Threshold: <= ${luxThreshold} lux`,
      '',
      '1. RFID ACCESS CONTROL SUMMARY',
      `- Total scans logged: ${accessLogs.length}`,
      `- Access granted: ${grantedCount}`,
      `- Time-window violations: ${violationCount}`,
      '',
      '2. PIR MOTION & LDR LIGHT SUMMARY',
      `- Total sensor readings: ${readings.length}`,
      `- PIR motion triggers: ${pirTriggerCount}`,
      `- Low-light motion triggers: ${lowLightMotionCount}`,
      `- Ambient light (avg / min / max): ${avgLux} / ${minLux} / ${maxLux} lux`,
      '',
      '3. ALERT & AUTOMATION SUMMARY',
      `- Total AI alerts: ${alerts.length}`,
      `- Open alerts requiring review: ${openAlertCount}`,
      `- n8n webhook configured: ${workflowConfig?.webhookUrl ? 'Yes' : 'No'}`,
      '',
      '4. RECENT ACCESS EVENTS',
      ...accessLogs
        .slice(0, 15)
        .map(
          (l) =>
            `[${l.outcome.toUpperCase()}] ${l.attemptTime} | ${l.cardUid} (${l.cardHolder}) @ ${l.location} | PIR: ${l.pirMotion ? 'YES' : 'NO'} | ${l.lux} lux | ${l.reason}`,
        ),
    ];

    const blob = new Blob([reportLines.join('\n')], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'lumenwatch-summary-report.txt';
    anchor.click();
    URL.revokeObjectURL(url);
  }

  if (!isAuthenticated) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-2xl mx-auto">
        <h2 className="text-xl font-semibold text-slate-900">
          Sign in to test RFID access &amp; generate reports
        </h2>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          Connect your Google account to configure allowed entry hours, scan RFID cards with automatic violation logging, pair PIR &amp; LDR readings, and export summary reports from Firestore.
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

  const filteredLogs = accessLogs.filter((l) => filter === 'all' || l.outcome === filter);

  return (
    <div className="space-y-6">
      {/* Scanner + Summary Report Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* RFID Card Scan Form */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="pb-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#0F766E]" />
                <span>RFID Access Check &amp; Sensor Trigger</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Validates card scan time against allowed hours, grants access (reading PIR &amp; LDR) or logs a violation, saves to Firebase, and triggers n8n.
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmitScan} className="pt-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Allowed start time
                </label>
                <input
                  type="time"
                  value={allowedStart}
                  onChange={(e) => setAllowedStart(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F766E]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Allowed end time
                </label>
                <input
                  type="time"
                  value={allowedEnd}
                  onChange={(e) => setAllowedEnd(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F766E]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  RFID Card UID
                </label>
                <input
                  type="text"
                  required
                  maxLength={40}
                  value={cardUid}
                  onChange={(e) => setCardUid(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F766E]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Cardholder
                </label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={cardHolder}
                  onChange={(e) => setCardHolder(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F766E]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Scan time (24h)
                </label>
                <input
                  type="time"
                  required
                  value={attemptTime}
                  onChange={(e) => setAttemptTime(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F766E]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Door / Zone
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F766E]"
                />
              </div>
              <div className="flex items-end gap-2">
                <button
                  type="button"
                  onClick={() => setAttemptTime('10:30')}
                  className="flex-1 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  Test 10:30
                </button>
                <button
                  type="button"
                  onClick={() => setAttemptTime('23:15')}
                  className="flex-1 py-2 text-xs font-medium text-[#DC2626] border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  Test 23:15
                </button>
              </div>
            </div>

            {/* Paired PIR + LDR capture settings when access is granted */}
            <div className="p-4 bg-slate-50 rounded-lg space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-slate-800">
                  Post-Access Environmental Sensor Read (PIR &amp; LDR)
                </span>
                <span
                  className={
                    previewGranted ? 'text-[#16A34A] font-medium' : 'text-[#DC2626] font-medium'
                  }
                >
                  {previewGranted
                    ? `Within hours (${allowedStart}–${allowedEnd}) → Grant & read sensors`
                    : `Outside hours (${allowedStart}–${allowedEnd}) → Log violation`}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700">
                    <input
                      type="checkbox"
                      checked={pirMotion}
                      onChange={(e) => setPirMotion(e.target.checked)}
                      className="accent-[#0F766E]"
                    />
                    <span>PIR motion detected</span>
                  </label>
                </div>
                <div>
                  <div className="flex justify-between text-slate-600 mb-1">
                    <span>LDR Light</span>
                    <span className="font-mono tabular-nums">
                      {lux} lux (ADC {luxToAdc(lux)})
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={800}
                    step={5}
                    value={Math.min(800, lux)}
                    onChange={(e) => setLux(Number(e.target.value))}
                    className="w-full accent-[#0F766E] cursor-pointer"
                  />
                </div>
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={forwardWebhook}
                onChange={(e) => setForwardWebhook(e.target.checked)}
                className="accent-[#0F766E]"
              />
              <span>
                Trigger n8n workflow webhook on scan{' '}
                {workflowConfig?.webhookUrl ? '(configured)' : '(not set)'}
              </span>
            </label>

            {lastResult && (
              <p
                className={`text-xs font-medium ${
                  lastResult.ok && lastResult.outcome === 'granted'
                    ? 'text-[#16A34A]'
                    : 'text-[#DC2626]'
                }`}
              >
                {lastResult.message}
              </p>
            )}

            <button
              type="submit"
              disabled={scanning}
              className="px-5 py-2.5 text-sm font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              {scanning ? 'Processing Scan...' : 'Scan RFID Card'}
            </button>
          </form>
        </section>

        {/* Automated Summary Report Card */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="pb-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#0F766E]" />
              <span>Cloud Summary Report</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Aggregates RFID access outcomes, violations, PIR triggers, LDR illuminance, and alerts from Firebase.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4 text-xs">
            <div className="p-3.5 bg-slate-50 rounded-lg">
              <div className="text-slate-500">Access Granted</div>
              <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#16A34A]">
                {grantedCount}
              </div>
            </div>
            <div className="p-3.5 bg-slate-50 rounded-lg">
              <div className="text-slate-500">Time Violations</div>
              <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#DC2626]">
                {violationCount}
              </div>
            </div>
            <div className="p-3.5 bg-slate-50 rounded-lg">
              <div className="text-slate-500">Avg Ambient Light</div>
              <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900">
                {readings.length > 0 ? `${avgLux} lux` : '—'}
              </div>
            </div>
            <div className="p-3.5 bg-slate-50 rounded-lg">
              <div className="text-slate-500">Low-Light Motion</div>
              <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#D97706]">
                {lowLightMotionCount}
              </div>
            </div>
          </div>

          <dl className="divide-y divide-slate-100 text-xs">
            <div className="py-2 flex justify-between gap-4">
              <dt className="text-slate-500">Permitted access hours</dt>
              <dd className="font-mono tabular-nums text-slate-900">
                {allowedStart} – {allowedEnd}
              </dd>
            </div>
            <div className="py-2 flex justify-between gap-4">
              <dt className="text-slate-500">LDR light range (min / max)</dt>
              <dd className="font-mono tabular-nums text-slate-900">
                {readings.length > 0 ? `${minLux} / ${maxLux} lux` : '—'}
              </dd>
            </div>
            <div className="py-2 flex justify-between gap-4">
              <dt className="text-slate-500">Total PIR motion readings</dt>
              <dd className="font-mono tabular-nums text-slate-900">{pirTriggerCount}</dd>
            </div>
            <div className="py-2 flex justify-between gap-4">
              <dt className="text-slate-500">Open AI alerts</dt>
              <dd className="font-mono tabular-nums text-slate-900">{openAlertCount}</dd>
            </div>
          </dl>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
            <button
              type="button"
              onClick={handleExportSummaryReport}
              className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Summary (.txt)</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Logs (.csv)</span>
            </button>
          </div>
        </section>
      </div>

      {/* Access & Violation Audit Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                ['all', `All (${accessLogs.length})`],
                ['granted', `Granted (${grantedCount})`],
                ['violation', `Violations (${violationCount})`],
              ] as Array<[LogFilter, string]>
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
            Stored immutably in Firestore collection accessLogs
          </p>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="py-12 px-6 text-center text-sm text-slate-500">
            No RFID access events logged yet. Scan a card above to test allowed hours and violation tracking.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 px-5 font-medium">Card / Holder</th>
                  <th className="py-2.5 px-3 font-medium">Location</th>
                  <th className="py-2.5 px-3 font-medium">Time / Window</th>
                  <th className="py-2.5 px-3 font-medium">Outcome</th>
                  <th className="py-2.5 px-3 font-medium">PIR / Lux</th>
                  <th className="py-2.5 px-3 font-medium text-right">Logged</th>
                  <th className="py-2.5 px-5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-5">
                      <div className="font-medium text-slate-900">{log.cardHolder}</div>
                      <div className="font-mono text-slate-500">{log.cardUid}</div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">{log.location}</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {log.attemptTime} · {log.allowedStart}–{log.allowedEnd}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {log.outcome === 'granted' ? (
                        <span className="inline-flex items-center gap-1 text-[#16A34A] font-medium">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>Granted</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#DC2626] font-medium">
                          <ShieldX className="w-3.5 h-3.5" />
                          <span>Violation</span>
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {log.outcome === 'granted'
                        ? `${log.pirMotion ? 'Motion' : 'Idle'} · ${log.lux} lux`
                        : 'Skipped'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {formatCreatedAt(log.createdAt)}
                    </td>
                    <td className="py-2.5 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => void onDeleteAccessLog(log.id)}
                        aria-label="Delete access log"
                        className="p-1.5 text-slate-400 hover:text-[#DC2626] transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
