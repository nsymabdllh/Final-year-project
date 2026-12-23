import {
  ArrowRight,
  Cpu,
  KeyRound,
  Clock,
  Activity,
  Database,
  Workflow,
  FileText,
  Sun,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
} from 'lucide-react';
import type {
  AccessLog,
  AlertEvent,
  AppSection,
  SensorDevice,
  SensorReading,
  WorkflowConfig,
} from '../lib/types';
import { TelemetryChart } from './TelemetryChart';

interface OverviewSectionProps {
  isAuthenticated: boolean;
  onSignIn: () => void;
  onNavigate: (section: AppSection) => void;
  devices: SensorDevice[];
  readings: SensorReading[];
  alerts: AlertEvent[];
  accessLogs: AccessLog[];
  workflowConfig: WorkflowConfig | null;
}

const HERO_IMAGE = '/src/assets/images/hero_sensor_kit_1798000353737.jpg';
const PIR_IMAGE = '/src/assets/images/pir_sensor_detail_1798000354363.jpg';
const LDR_IMAGE = '/src/assets/images/ldr_sensor_detail_1798000353549.jpg';

function conditionLabel(cond: SensorReading['triggerCondition']): {
  label: string;
  className: string;
} {
  switch (cond) {
    case 'low_light_motion':
      return { label: 'Low-light motion', className: 'text-[#DC2626] font-medium' };
    case 'daylight_motion':
      return { label: 'Daylight motion', className: 'text-[#0F766E] font-medium' };
    case 'low_light_idle':
      return { label: 'Low light', className: 'text-[#D97706]' };
    default:
      return { label: 'Normal', className: 'text-[#16A34A]' };
  }
}

function formatTime(ts?: SensorReading['createdAt']): string {
  if (!ts || typeof ts.toDate !== 'function') return 'Just now';
  return ts.toDate().toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const PROCESS_STEPS: Array<{
  step: string;
  title: string;
  desc: string;
  branch?: string;
  target: AppSection;
  icon: typeof Cpu;
}> = [
  {
    step: '01',
    title: 'ESP32 & Wi-Fi Init',
    desc: 'Boots board, syncs NTP clock, and establishes Wi-Fi connectivity.',
    target: 'hardware',
    icon: Cpu,
  },
  {
    step: '02',
    title: 'RFID Card Input',
    desc: 'Checks MFRC522 reader for presented authorized RFID tag.',
    target: 'access',
    icon: KeyRound,
  },
  {
    step: '03',
    title: 'Time Validation',
    desc: 'Allowed hours grant entry; out-of-hours scans log a violation.',
    branch: 'Granted / Violation',
    target: 'access',
    icon: Clock,
  },
  {
    step: '04',
    title: 'PIR & LDR Read',
    desc: 'After access is granted, captures motion state and lux level.',
    target: 'telemetry',
    icon: Activity,
  },
  {
    step: '05',
    title: 'Firebase Storage',
    desc: 'Saves access logs, violations, and sensor readings securely.',
    target: 'telemetry',
    icon: Database,
  },
  {
    step: '06',
    title: 'n8n AI Workflow',
    desc: 'Evaluates anomalies and sends automated email or chat alerts.',
    target: 'workflow',
    icon: Workflow,
  },
  {
    step: '07',
    title: 'Summary Report',
    desc: 'Compiles access events and environmental readings for export.',
    target: 'access',
    icon: FileText,
  },
];

export function OverviewSection({
  isAuthenticated,
  onSignIn,
  onNavigate,
  devices,
  readings,
  alerts,
  accessLogs,
  workflowConfig,
}: OverviewSectionProps) {
  const luxThreshold = workflowConfig?.luxThreshold ?? 120;
  const grantedCount = accessLogs.filter((l) => l.outcome === 'granted').length;
  const violationCount = accessLogs.filter((l) => l.outcome === 'violation').length;
  const lowLightMotionCount = readings.filter(
    (r) => r.triggerCondition === 'low_light_motion',
  ).length;
  const latestReading = readings[0];
  const openAlerts = alerts.filter((a) => a.status === 'open').length;

  return (
    <div className="space-y-8">
      {/* Hero Split — items-stretch for balanced height */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-6 p-7 lg:p-9 flex flex-col justify-between gap-6">
          <div>
            <p className="text-xs text-slate-500 font-medium">
              ESP32 · RFID Access Control · PIR &amp; LDR Sensors · Firebase · n8n AI
            </p>
            <h1 className="mt-3 text-3xl lg:text-[2.25rem] font-bold tracking-tight text-slate-900 leading-[1.15]">
              Integrated Access Control, Sensing &amp; Cloud Reporting
            </h1>
            <p className="mt-4 text-[15px] text-slate-600 leading-relaxed max-w-xl">
              An ESP32 establishes Wi-Fi connectivity, validates RFID card scans against permitted hours (granting access or logging violations), reads PIR motion and LDR light levels upon entry, stores every record in Firebase, triggers your n8n AI workflow for automated alerts, and generates summary reports of all access and sensor activity.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {isAuthenticated ? (
              <button
                type="button"
                onClick={() => onNavigate('access')}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Open RFID &amp; Reports</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Connect with Google</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('workflow')}
              className="px-4 py-2.5 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              View n8n AI Workflow
            </button>
          </div>
        </div>

        <div className="lg:col-span-6 relative bg-slate-100 min-h-[260px]">
          <img
            src={HERO_IMAGE}
            alt="Paired PIR motion sensor Fresnel dome, LDR photoresistor, and ESP32 microcontroller hub"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover lg:h-full"
          />
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-900/75 via-slate-900/30 to-transparent px-6 py-4">
            <p className="text-xs text-slate-100 font-medium">
              ESP32 node · {devices.length} registered {devices.length === 1 ? 'device' : 'devices'} · Low-light cutoff {luxThreshold} lux
            </p>
          </div>
        </div>
      </section>

      {/* 4-column KPI strip directly below hero split */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>RFID Access Granted</span>
            <ShieldCheck className="w-4 h-4 text-slate-400" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#16A34A]">
            {grantedCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Verified within allowed hours
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Time Violations</span>
            <ShieldX className="w-4 h-4 text-slate-400" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#DC2626]">
            {violationCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Logged outside permitted window
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Low-Light Triggers</span>
            <ShieldAlert className="w-4 h-4 text-slate-400" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {lowLightMotionCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {openAlerts} open {openAlerts === 1 ? 'alert' : 'alerts'} awaiting review
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Latest Ambient Light</span>
            <Sun className="w-4 h-4 text-slate-400" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {latestReading ? `${latestReading.lux} lux` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Cutoff ≤ <span className="font-mono tabular-nums">{luxThreshold}</span> lux
          </p>
        </div>
      </section>

      {/* ESP32 End-to-End Working Process Flowchart */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="pb-4 border-b border-slate-200 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              System Working Process Flowchart
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              End-to-end sequence from ESP32 initialization and RFID time validation to Firebase storage, n8n automation, and reporting.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('access')}
            className="text-xs font-medium text-[#0F766E] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Run access scan
          </button>
        </div>

        <div className="pt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3">
          {PROCESS_STEPS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.step}
                type="button"
                onClick={() => onNavigate(item.target)}
                className="text-left p-4 rounded-xl border border-slate-200 hover:border-[#0F766E] bg-white transition-colors flex flex-col gap-2 cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono tabular-nums text-xs text-slate-500">
                    {item.step}.
                  </span>
                  <Icon className="w-4 h-4 text-[#0F766E] shrink-0" />
                </div>
                <div className="text-sm font-semibold text-slate-900 leading-snug">
                  {item.title}
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {item.desc}
                </p>
                {item.branch && (
                  <p className="text-[11px] font-medium text-[#D97706] mt-auto pt-1">
                    {item.branch}
                  </p>
                )}
              </button>
            );
          })}
        </div>

        {/* Crisp decision branch summary */}
        <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="p-3 bg-slate-50 rounded-lg text-slate-700">
            <span className="font-semibold text-[#16A34A]">Valid time path:</span>{' '}
            RFID Granted → Read PIR &amp; LDR sensors → Store in Firebase → Trigger n8n AI workflow → Include in report.
          </div>
          <div className="p-3 bg-slate-50 rounded-lg text-slate-700">
            <span className="font-semibold text-[#DC2626]">Violation path:</span>{' '}
            Out-of-hours RFID scan → Log Violation → Store in Firebase → Trigger n8n alert workflow → Include in report.
          </div>
        </div>
      </section>

      {/* Telemetry Chart */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-slate-200">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Ambient Light &amp; Motion Timeline
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Recent Firestore telemetry showing LDR illuminance relative to your low-light trigger cutoff.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('telemetry')}
            className="text-xs font-medium text-[#0F766E] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Log reading
          </button>
        </div>
        <div className="pt-5">
          <TelemetryChart readings={readings} luxThreshold={luxThreshold} />
        </div>
      </section>

      {/* Hardware Pairing + Recent Activity */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col sm:flex-row">
            <img
              src={PIR_IMAGE}
              alt="HC-SR501 PIR passive infrared motion sensor module"
              referrerPolicy="no-referrer"
              className="w-full sm:w-36 h-32 sm:h-auto object-cover bg-slate-100 shrink-0"
            />
            <div className="p-4 flex flex-col justify-center">
              <p className="text-xs text-slate-500">Motion Sensing · Digital GPIO</p>
              <h3 className="mt-1 text-sm font-semibold text-slate-900">
                PIR Motion Sensor (HC-SR501)
              </h3>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Reads infrared movement immediately after RFID access is granted to confirm occupancy and detect dark-zone activity.
              </p>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col sm:flex-row">
            <img
              src={LDR_IMAGE}
              alt="LDR cadmium-sulfide photoresistor ambient light sensor module"
              referrerPolicy="no-referrer"
              className="w-full sm:w-36 h-32 sm:h-auto object-cover bg-slate-100 shrink-0"
            />
            <div className="p-4 flex flex-col justify-center">
              <p className="text-xs text-slate-500">Ambient Light · Analog ADC</p>
              <h3 className="mt-1 text-sm font-semibold text-slate-900">
                LDR Light Sensor Module
              </h3>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Measures surrounding luminance via a 10kΩ voltage divider, converted to estimated lux to gate night-time motion alerts.
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <h2 className="text-base font-semibold text-slate-900">
              Recent Sensor Events
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('alerts')}
              className="text-xs font-medium text-[#0F766E] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              View alerts ({alerts.length})
            </button>
          </div>
          {readings.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-slate-500">
              {isAuthenticated
                ? 'No readings stored yet. Scan an RFID card or log a reading in Live Telemetry.'
                : 'Sign in with Google to view your private Firebase access logs, readings, and alerts.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 px-5 font-medium">Node / Zone</th>
                    <th className="py-2.5 px-3 font-medium">PIR</th>
                    <th className="py-2.5 px-3 font-medium text-right">Lux</th>
                    <th className="py-2.5 px-3 font-medium">Condition</th>
                    <th className="py-2.5 px-5 font-medium text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {readings.slice(0, 6).map((r) => {
                    const cond = conditionLabel(r.triggerCondition);
                    return (
                      <tr key={r.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-5">
                          <div className="font-medium text-slate-900">{r.deviceName}</div>
                          <div className="text-slate-500">{r.location}</div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">
                          {r.pirMotion ? 'Detected' : 'Idle'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                          {r.lux}
                        </td>
                        <td className={`py-2.5 px-3 whitespace-nowrap ${cond.className}`}>
                          {cond.label}
                        </td>
                        <td className="py-2.5 px-5 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {formatTime(r.createdAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
