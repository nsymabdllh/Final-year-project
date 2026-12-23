import { useState, type FormEvent } from 'react';
import { Plus, Trash2, Search } from 'lucide-react';
import type {
  BoardType,
  SensorDevice,
  SensorReading,
  WorkflowConfig,
} from '../lib/types';
import { BOARD_TYPES, classifyCondition, luxToAdc } from '../lib/validation';

interface TelemetrySectionProps {
  isAuthenticated: boolean;
  onSignIn: () => void;
  devices: SensorDevice[];
  readings: SensorReading[];
  workflowConfig: WorkflowConfig | null;
  onAddDevice: (input: {
    name: string;
    location: string;
    boardType: BoardType;
    pirPin: string;
    ldrPin: string;
  }) => Promise<string | null>;
  onDeleteDevice: (deviceId: string) => Promise<void>;
  onLogReading: (input: {
    device: SensorDevice;
    pirMotion: boolean;
    lux: number;
    note: string;
    runAiAgent: boolean;
    forwardWebhook: boolean;
  }) => Promise<{ ok: boolean; message: string }>;
  onDeleteReading: (readingId: string) => Promise<void>;
}

type ReadingFilter = 'all' | 'low_light_motion' | 'motion' | 'low_light';

function formatTimestamp(ts?: SensorReading['createdAt']): string {
  if (!ts || typeof ts.toDate !== 'function') return 'Just now';
  return ts.toDate().toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function TelemetrySection({
  isAuthenticated,
  onSignIn,
  devices,
  readings,
  workflowConfig,
  onAddDevice,
  onDeleteDevice,
  onLogReading,
  onDeleteReading,
}: TelemetrySectionProps) {
  const luxThreshold = workflowConfig?.luxThreshold ?? 120;

  // Device form state
  const [showDeviceForm, setShowDeviceForm] = useState(false);
  const [devName, setDevName] = useState('Entryway Sensor Node');
  const [devLocation, setDevLocation] = useState('Main Hallway');
  const [devBoard, setDevBoard] = useState<BoardType>('ESP32');
  const [devPirPin, setDevPirPin] = useState('GPIO 27');
  const [devLdrPin, setDevLdrPin] = useState('GPIO 34 (ADC)');
  const [devError, setDevError] = useState<string | null>(null);
  const [savingDevice, setSavingDevice] = useState(false);

  // Reading form state
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [pirMotion, setPirMotion] = useState(true);
  const [lux, setLux] = useState(28);
  const [note, setNote] = useState('');
  const [runAiAgent, setRunAiAgent] = useState(true);
  const [forwardWebhook, setForwardWebhook] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Filters
  const [filter, setFilter] = useState<ReadingFilter>('all');
  const [searchTerm, setSearchTerm] = useState('');

  const activeDevice =
    devices.find((d) => d.id === selectedDeviceId) || devices[0] || null;

  const previewAdc = luxToAdc(lux);
  const previewCond = classifyCondition(pirMotion, lux, luxThreshold);

  const filteredReadings = readings.filter((r) => {
    if (filter === 'low_light_motion' && r.triggerCondition !== 'low_light_motion') {
      return false;
    }
    if (filter === 'motion' && !r.pirMotion) return false;
    if (filter === 'low_light' && !r.isLowLight) return false;
    const term = searchTerm.trim().toLowerCase();
    if (!term) return true;
    return (
      r.deviceName.toLowerCase().includes(term) ||
      r.location.toLowerCase().includes(term) ||
      (r.note || '').toLowerCase().includes(term)
    );
  });

  async function handleCreateDevice(e: FormEvent) {
    e.preventDefault();
    setDevError(null);
    setSavingDevice(true);
    try {
      const err = await onAddDevice({
        name: devName,
        location: devLocation,
        boardType: devBoard,
        pirPin: devPirPin,
        ldrPin: devLdrPin,
      });
      if (err) {
        setDevError(err);
      } else {
        setShowDeviceForm(false);
        setDevName('');
        setDevLocation('');
      }
    } finally {
      setSavingDevice(false);
    }
  }

  async function handleSubmitReading(e: FormEvent) {
    e.preventDefault();
    if (!activeDevice) {
      setFeedback({ ok: false, text: 'Register a sensor node before logging readings.' });
      return;
    }
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await onLogReading({
        device: activeDevice,
        pirMotion,
        lux: Number(lux),
        note,
        runAiAgent,
        forwardWebhook,
      });
      setFeedback({ ok: res.ok, text: res.message });
      if (res.ok) setNote('');
    } finally {
      setSubmitting(false);
    }
  }

  if (!isAuthenticated) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-2xl mx-auto">
        <h2 className="text-xl font-semibold text-slate-900">
          Sign in to manage sensors &amp; telemetry
        </h2>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          Connect your Google account to register PIR + LDR sensor nodes, write readings to your private Firestore database, and trigger n8n AI evaluations.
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

  return (
    <div className="space-y-6">
      {/* Nodes + Log Reading Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Registered Sensor Nodes */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-200">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Sensor Nodes
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Paired PIR motion + LDR light modules
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowDeviceForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F766E] border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{showDeviceForm ? 'Close' : 'Add Node'}</span>
            </button>
          </div>

          {showDeviceForm && (
            <form onSubmit={handleCreateDevice} className="pt-4 pb-5 border-b border-slate-200 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Node name
                </label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={devName}
                  onChange={(e) => setDevName(e.target.value)}
                  placeholder="Front Porch Node"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F766E]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Location
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={devLocation}
                    onChange={(e) => setDevLocation(e.target.value)}
                    placeholder="Main Hallway"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F766E]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Board
                  </label>
                  <select
                    value={devBoard}
                    onChange={(e) => setDevBoard(e.target.value as BoardType)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F766E]"
                  >
                    {BOARD_TYPES.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    PIR OUT pin
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={24}
                    value={devPirPin}
                    onChange={(e) => setDevPirPin(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F766E]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    LDR ADC pin
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={24}
                    value={devLdrPin}
                    onChange={(e) => setDevLdrPin(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F766E]"
                  />
                </div>
              </div>
              {devError && (
                <p className="text-xs text-[#DC2626]">{devError}</p>
              )}
              <button
                type="submit"
                disabled={savingDevice}
                className="w-full py-2 text-xs font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {savingDevice ? 'Saving...' : 'Save Sensor Node'}
              </button>
            </form>
          )}

          {devices.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-slate-600">No sensor nodes registered yet.</p>
              <button
                type="button"
                onClick={() => setShowDeviceForm(true)}
                className="mt-3 px-4 py-2 text-xs font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] transition-colors cursor-pointer whitespace-nowrap"
              >
                Register First Node
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 mt-1">
              {devices.map((d) => {
                const selected = activeDevice?.id === d.id;
                return (
                  <li
                    key={d.id}
                    className={`py-3 flex items-center justify-between gap-3 ${selected ? 'text-slate-900' : 'text-slate-700'}`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedDeviceId(d.id)}
                      className="text-left flex-1 min-w-0 cursor-pointer"
                    >
                      <div className="text-sm font-medium truncate">
                        {d.name}
                        {selected && (
                          <span className="ml-2 text-xs font-normal text-[#0F766E]">
                            Selected
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 truncate mt-0.5">
                        {d.location} · {d.boardType} · {d.pirPin} / {d.ldrPin}
                      </div>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${d.name}`}
                      onClick={() => void onDeleteDevice(d.id)}
                      className="p-2 text-slate-400 hover:text-[#DC2626] transition-colors shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Log Sensor Reading + AI Evaluation */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
          <div className="pb-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              Send Sensor Reading
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Writes an immutable PIR + LDR reading to Firestore and optionally evaluates it with the AI Agent and dispatches to your n8n webhook.
            </p>
          </div>

          <form onSubmit={handleSubmitReading} className="pt-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Target sensor node
                </label>
                <select
                  value={activeDevice?.id || ''}
                  onChange={(e) => setSelectedDeviceId(e.target.value)}
                  disabled={devices.length === 0}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-50 focus:outline-none focus:border-[#0F766E]"
                >
                  {devices.length === 0 ? (
                    <option value="">Add a sensor node first</option>
                  ) : (
                    devices.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.location})
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  PIR motion state
                </label>
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setPirMotion(true)}
                    className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      pirMotion
                        ? 'bg-white text-[#DC2626] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Motion Detected
                  </button>
                  <button
                    type="button"
                    onClick={() => setPirMotion(false)}
                    className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      !pirMotion
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    No Motion
                  </button>
                </div>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label htmlFor="lux-slider" className="font-medium text-slate-700">
                  LDR Ambient Light Level
                </label>
                <span className="font-mono tabular-nums text-slate-700">
                  {lux} lux · ADC {previewAdc} / 4095
                </span>
              </div>
              <input
                id="lux-slider"
                type="range"
                min={0}
                max={1000}
                step={1}
                value={Math.min(1000, lux)}
                onChange={(e) => setLux(Number(e.target.value))}
                className="w-full accent-[#0F766E] cursor-pointer"
              />
              <div className="flex items-center justify-between mt-1.5 text-xs text-slate-500">
                <span>0 lux (Dark)</span>
                <span className="font-mono tabular-nums">
                  Threshold: {luxThreshold} lux
                </span>
                <span>1,000 lux (Bright indoor)</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 py-2.5 px-3.5 bg-slate-50 rounded-lg text-xs">
              <span className="text-slate-600">
                Predicted classification:{' '}
                <strong
                  className={
                    previewCond.triggerCondition === 'low_light_motion'
                      ? 'text-[#DC2626]'
                      : previewCond.triggerCondition === 'low_light_idle'
                        ? 'text-[#D97706]'
                        : previewCond.triggerCondition === 'daylight_motion'
                          ? 'text-[#0F766E]'
                          : 'text-[#16A34A]'
                  }
                >
                  {previewCond.triggerCondition === 'low_light_motion'
                    ? 'Low-light motion (alert eligible)'
                    : previewCond.triggerCondition === 'low_light_idle'
                      ? 'Low light, idle'
                      : previewCond.triggerCondition === 'daylight_motion'
                        ? 'Daylight motion (normal)'
                        : 'Normal ambient lighting'}
                </strong>
              </span>
              <input
                type="number"
                min={0}
                max={100000}
                aria-label="Exact lux value"
                value={lux}
                onChange={(e) => setLux(Math.max(0, Math.min(100000, Number(e.target.value) || 0)))}
                className="w-24 px-2 py-1 text-right font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:outline-none focus:border-[#0F766E]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Optional context note
              </label>
              <input
                type="text"
                maxLength={200}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g., Simulated hallway movement after lights switched off"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F766E]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-6 text-xs text-slate-700">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={runAiAgent}
                  onChange={(e) => setRunAiAgent(e.target.checked)}
                  className="accent-[#0F766E]"
                />
                <span>Run AI Agent evaluation &amp; create alert if flagged</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={forwardWebhook}
                  onChange={(e) => setForwardWebhook(e.target.checked)}
                  className="accent-[#0F766E]"
                />
                <span>
                  Forward to n8n webhook{' '}
                  {workflowConfig?.webhookUrl ? '(configured)' : '(not set)'}
                </span>
              </label>
            </div>

            {feedback && (
              <p
                className={`text-xs font-medium ${
                  feedback.ok ? 'text-[#16A34A]' : 'text-[#DC2626]'
                }`}
              >
                {feedback.text}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting || !activeDevice}
              className="px-5 py-2.5 text-sm font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              {submitting ? 'Logging & Evaluating...' : 'Log Reading & Trigger Pipeline'}
            </button>
          </form>
        </section>
      </div>

      {/* Telemetry History Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                ['all', 'All'],
                ['low_light_motion', 'Low-Light Motion'],
                ['motion', 'Motion Only'],
                ['low_light', 'Low Light'],
              ] as Array<[ReadingFilter, string]>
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

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter by node or note..."
              className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F766E]"
            />
          </div>
        </div>

        {filteredReadings.length === 0 ? (
          <div className="py-12 px-6 text-center text-sm text-slate-500">
            No matching telemetry readings found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 px-5 font-medium">Node / Location</th>
                  <th className="py-2.5 px-3 font-medium">PIR</th>
                  <th className="py-2.5 px-3 font-medium text-right">Lux</th>
                  <th className="py-2.5 px-3 font-medium text-right">ADC</th>
                  <th className="py-2.5 px-3 font-medium">Condition</th>
                  <th className="py-2.5 px-3 font-medium">Note</th>
                  <th className="py-2.5 px-3 font-medium text-right">Recorded</th>
                  <th className="py-2.5 px-5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredReadings.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-5">
                      <div className="font-medium text-slate-900">{r.deviceName}</div>
                      <div className="text-slate-500">{r.location}</div>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-slate-700">
                      {r.pirMotion ? 'Detected' : 'Idle'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                      {r.lux}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                      {r.rawAdc}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={
                          r.triggerCondition === 'low_light_motion'
                            ? 'text-[#DC2626] font-medium'
                            : r.triggerCondition === 'low_light_idle'
                              ? 'text-[#D97706]'
                              : r.triggerCondition === 'daylight_motion'
                                ? 'text-[#0F766E]'
                                : 'text-[#16A34A]'
                        }
                      >
                        {r.triggerCondition.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-500 max-w-[200px] truncate">
                      {r.note || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {formatTimestamp(r.createdAt)}
                    </td>
                    <td className="py-2.5 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => void onDeleteReading(r.id)}
                        aria-label="Delete reading"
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
