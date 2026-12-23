import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Cpu,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldAlert,
  Workflow,
  X,
} from 'lucide-react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { AccessSection } from './components/AccessSection';
import { AlertsSection } from './components/AlertsSection';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HardwareSection } from './components/HardwareSection';
import { OverviewSection } from './components/OverviewSection';
import { TelemetrySection } from './components/TelemetrySection';
import { WorkflowSection } from './components/WorkflowSection';
import { db, handleFirestoreError, OperationType } from './lib/firebase';
import { FirebaseProvider, useFirebaseAuth } from './lib/firebaseContext';
import type {
  AccessLog,
  AlertEvent,
  AlertStatus,
  AppSection,
  BoardType,
  ChatPlatform,
  DispatchChannel,
  DispatchResponse,
  EvaluationResponse,
  SensorDevice,
  SensorReading,
  WorkflowConfig,
} from './lib/types';
import {
  clampString,
  classifyCondition,
  DEFAULT_AI_SYSTEM_PROMPT,
  isValidSeverity,
  isWithinAllowedWindow,
  luxToAdc,
  sanitizeChannels,
  validateAccessLogInput,
  validateDeviceInput,
  validateReadingInput,
} from './lib/validation';

const NAV_ITEMS: Array<{
  id: AppSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'access', label: 'RFID & Reports', icon: KeyRound },
  { id: 'telemetry', label: 'Live Telemetry', icon: Activity },
  { id: 'workflow', label: 'n8n AI Workflow', icon: Workflow },
  { id: 'alerts', label: 'Alerts', icon: ShieldAlert },
  { id: 'hardware', label: 'Hardware Setup', icon: Cpu },
];

function DashboardShell() {
  const {
    user,
    authReady,
    authError,
    signingIn,
    signInWithGoogle,
    logout,
    getIdToken,
  } = useFirebaseAuth();

  const [section, setSection] = useState<AppSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [devices, setDevices] = useState<SensorDevice[]>([]);
  const [readings, setReadings] = useState<SensorReading[]>([]);
  const [alerts, setAlerts] = useState<AlertEvent[]>([]);
  const [accessLogs, setAccessLogs] = useState<AccessLog[]>([]);
  const [workflowConfig, setWorkflowConfig] = useState<WorkflowConfig | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);

  const uid = user?.uid ?? null;

  useEffect(() => {
    if (!authReady || !uid) {
      setDevices([]);
      setReadings([]);
      setAlerts([]);
      setAccessLogs([]);
      setWorkflowConfig(null);
      return;
    }

    setDataError(null);

    const sortByCreatedDesc = <T extends { createdAt?: { toMillis?: () => number } }>(
      items: T[],
    ): T[] =>
      [...items].sort(
        (a, b) =>
          (b.createdAt?.toMillis?.() ?? Number.MAX_SAFE_INTEGER) -
          (a.createdAt?.toMillis?.() ?? Number.MAX_SAFE_INTEGER),
      );

    const devicesQuery = query(
      collection(db, 'devices'),
      where('ownerId', '==', uid),
      limit(50),
    );
    const readingsQuery = query(
      collection(db, 'readings'),
      where('ownerId', '==', uid),
      limit(100),
    );
    const alertsQuery = query(
      collection(db, 'alerts'),
      where('ownerId', '==', uid),
      limit(100),
    );

    const unsubDevices = onSnapshot(
      devicesQuery,
      (snap) => {
        setDevices(
          sortByCreatedDesc(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<SensorDevice, 'id'>),
            })),
          ),
        );
      },
      (err) => {
        setDataError('Could not load sensor nodes from Firestore.');
        handleFirestoreError(err, OperationType.LIST, 'devices');
      },
    );

    const unsubReadings = onSnapshot(
      readingsQuery,
      (snap) => {
        setReadings(
          sortByCreatedDesc(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<SensorReading, 'id'>),
            })),
          ),
        );
      },
      (err) => {
        setDataError('Could not load telemetry readings from Firestore.');
        handleFirestoreError(err, OperationType.LIST, 'readings');
      },
    );

    const unsubAlerts = onSnapshot(
      alertsQuery,
      (snap) => {
        setAlerts(
          sortByCreatedDesc(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<AlertEvent, 'id'>),
            })),
          ),
        );
      },
      (err) => {
        setDataError('Could not load alerts from Firestore.');
        handleFirestoreError(err, OperationType.LIST, 'alerts');
      },
    );

    const accessQuery = query(
      collection(db, 'accessLogs'),
      where('ownerId', '==', uid),
      limit(100),
    );

    const unsubAccess = onSnapshot(
      accessQuery,
      (snap) => {
        setAccessLogs(
          sortByCreatedDesc(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<AccessLog, 'id'>),
            })),
          ),
        );
      },
      (err) => {
        setDataError('Could not load RFID access logs from Firestore.');
        handleFirestoreError(err, OperationType.LIST, 'accessLogs');
      },
    );

    const workflowRef = doc(db, 'workflows', uid);
    void getDoc(workflowRef)
      .then((snap) => {
        if (snap.exists()) {
          setWorkflowConfig(snap.data() as WorkflowConfig);
        }
      })
      .catch((err) => {
        handleFirestoreError(err, OperationType.GET, `workflows/${uid}`);
      });

    return () => {
      unsubDevices();
      unsubReadings();
      unsubAlerts();
      unsubAccess();
    };
  }, [authReady, uid]);

  const handleAddDevice = useCallback(
    async (input: {
      name: string;
      location: string;
      boardType: BoardType;
      pirPin: string;
      ldrPin: string;
    }): Promise<string | null> => {
      if (!uid) return 'Please sign in first.';
      const err = validateDeviceInput({ ...input, status: 'active' });
      if (err) return err;
      try {
        await addDoc(collection(db, 'devices'), {
          ownerId: uid,
          name: clampString(input.name, 60),
          location: clampString(input.location, 80),
          boardType: input.boardType,
          pirPin: clampString(input.pirPin, 24),
          ldrPin: clampString(input.ldrPin, 24),
          status: 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return null;
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, 'devices');
      }
    },
    [uid],
  );

  const handleDeleteDevice = useCallback(async (deviceId: string) => {
    try {
      await deleteDoc(doc(db, 'devices', deviceId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `devices/${deviceId}`);
    }
  }, []);

  const handleDeleteReading = useCallback(async (readingId: string) => {
    try {
      await deleteDoc(doc(db, 'readings', readingId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `readings/${readingId}`);
    }
  }, []);

  const handleDeleteAlert = useCallback(async (alertId: string) => {
    try {
      await deleteDoc(doc(db, 'alerts', alertId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `alerts/${alertId}`);
    }
  }, []);

  const handleUpdateAlertStatus = useCallback(
    async (alertId: string, nextStatus: AlertStatus) => {
      try {
        await updateDoc(doc(db, 'alerts', alertId), {
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `alerts/${alertId}`);
      }
    },
    [],
  );

  const handleSaveWorkflowConfig = useCallback(
    async (
      next: Omit<WorkflowConfig, 'ownerId' | 'createdAt' | 'updatedAt'>,
    ): Promise<string | null> => {
      if (!uid) return 'Please sign in first.';
      const ref = doc(db, 'workflows', uid);
      try {
        const snap = await getDoc(ref);
        if (snap.exists()) {
          await updateDoc(ref, {
            ...next,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            ownerId: uid,
            ...next,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        const refreshed = await getDoc(ref);
        if (refreshed.exists()) {
          setWorkflowConfig(refreshed.data() as WorkflowConfig);
        }
        return null;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `workflows/${uid}`);
      }
    },
    [uid],
  );

  const callEvaluateApi = useCallback(
    async (payload: {
      deviceName: string;
      location: string;
      pirMotion: boolean;
      lux: number;
      rawAdc: number;
      luxThreshold: number;
      emailEnabled: boolean;
      emailRecipient: string;
      chatEnabled: boolean;
      chatChannel: ChatPlatform;
      chatTarget: string;
      aiSystemPrompt: string;
      note?: string;
    }): Promise<
      { ok: true; data: EvaluationResponse } | { ok: false; error: string }
    > => {
      const token = await getIdToken();
      if (!token) return { ok: false, error: 'Please sign in to run AI evaluation.' };
      const recentMotionCount = readings.filter((r) => r.pirMotion).length;
      try {
        const response = await fetch('/api/n8n/evaluate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ ...payload, recentMotionCount }),
        });
        const body = (await response.json()) as EvaluationResponse & {
          error?: string;
        };
        if (!response.ok) {
          return {
            ok: false,
            error: body.error || `Evaluation request failed (HTTP ${response.status}).`,
          };
        }
        return { ok: true, data: body };
      } catch {
        return { ok: false, error: 'Network error contacting the AI evaluation endpoint.' };
      }
    },
    [getIdToken, readings],
  );

  const callDispatchApi = useCallback(
    async (
      webhookUrl: string,
      event: Record<string, unknown>,
    ): Promise<DispatchResponse> => {
      const token = await getIdToken();
      if (!token) return { ok: false, message: 'Please sign in first.' };
      try {
        const response = await fetch('/api/n8n/dispatch', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ webhookUrl, event }),
        });
        const body = (await response.json()) as DispatchResponse;
        return body;
      } catch {
        return { ok: false, message: 'Network error dispatching to n8n webhook.' };
      }
    },
    [getIdToken],
  );

  const handleTestWebhook = useCallback(
    async (
      webhookUrl: string,
      draftConfig: {
        luxThreshold: number;
        emailRecipient: string;
        chatChannel: ChatPlatform;
        chatTarget: string;
      },
    ): Promise<DispatchResponse> => {
      return callDispatchApi(webhookUrl, {
        readingId: 'test-reading',
        deviceId: devices[0]?.id || 'test-device',
        deviceName: devices[0]?.name || 'Entryway Sensor Node',
        location: devices[0]?.location || 'Main Hallway',
        pirMotion: true,
        lux: 16,
        rawAdc: luxToAdc(16),
        luxThreshold: draftConfig.luxThreshold,
        isLowLight: 16 <= draftConfig.luxThreshold,
        triggerCondition: 'low_light_motion',
        severity: 'high',
        confidence: 92,
        aiSummary: 'Test dispatch triggered from LumenWatch n8n Workflow Studio.',
        emailSubject: '[LumenWatch] Test Low-Light Motion Alert',
        chatMessage: 'Test alert: PIR motion detected at Main Hallway (16 lux).',
        channels: ['n8n_webhook'],
        emailRecipient: draftConfig.emailRecipient,
        chatChannel: draftConfig.chatChannel,
        chatTarget: draftConfig.chatTarget,
        note: 'Connectivity check',
      });
    },
    [callDispatchApi, devices],
  );

  const handleLogReading = useCallback(
    async (input: {
      device: SensorDevice;
      pirMotion: boolean;
      lux: number;
      note: string;
      runAiAgent: boolean;
      forwardWebhook: boolean;
    }): Promise<{ ok: boolean; message: string }> => {
      if (!uid) return { ok: false, message: 'Please sign in first.' };
      const luxThreshold = workflowConfig?.luxThreshold ?? 120;
      const rawAdc = luxToAdc(input.lux);
      const readingError = validateReadingInput({
        lux: input.lux,
        rawAdc,
        note: input.note,
      });
      if (readingError) return { ok: false, message: readingError };

      const { isLowLight, triggerCondition } = classifyCondition(
        input.pirMotion,
        input.lux,
        luxThreshold,
      );

      let readingId: string;
      try {
        const trimmedNote = clampString(input.note, 200);
        const docPayload: Record<string, unknown> = {
          ownerId: uid,
          deviceId: input.device.id,
          deviceName: clampString(input.device.name, 60),
          location: clampString(input.device.location, 80),
          pirMotion: input.pirMotion,
          lux: Number(input.lux),
          rawAdc,
          isLowLight,
          triggerCondition,
          source: 'simulator',
          createdAt: serverTimestamp(),
        };
        if (trimmedNote) docPayload.note = trimmedNote;

        const created = await addDoc(collection(db, 'readings'), docPayload);
        readingId = created.id;
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, 'readings');
      }

      const webhookUrl = workflowConfig?.webhookUrl?.trim() || '';
      let summaryNote = `Reading saved (${input.lux} lux · ${input.pirMotion ? 'motion detected' : 'no motion'}).`;

      if (input.runAiAgent && triggerCondition === 'low_light_motion') {
        const evalRes = await callEvaluateApi({
          deviceName: input.device.name,
          location: input.device.location,
          pirMotion: input.pirMotion,
          lux: input.lux,
          rawAdc,
          luxThreshold,
          emailEnabled: workflowConfig?.emailEnabled ?? true,
          emailRecipient: workflowConfig?.emailRecipient ?? user?.email ?? '',
          chatEnabled: workflowConfig?.chatEnabled ?? true,
          chatChannel: workflowConfig?.chatChannel ?? 'slack',
          chatTarget: workflowConfig?.chatTarget ?? '#security-alerts',
          aiSystemPrompt: workflowConfig?.aiSystemPrompt ?? DEFAULT_AI_SYSTEM_PROMPT,
          note: input.note.trim() || undefined,
        });

        if (evalRes.ok) {
          const ev = evalRes.data;
          const channels: DispatchChannel[] = [];
          if (workflowConfig?.emailEnabled ?? true) channels.push('email');
          if (workflowConfig?.chatEnabled ?? true) {
            channels.push(workflowConfig?.chatChannel ?? 'slack');
          }
          if (input.forwardWebhook && webhookUrl) channels.push('n8n_webhook');

          let aiDecision: AlertEvent['aiDecision'] = ev.shouldAlert
            ? webhookUrl && input.forwardWebhook
              ? 'pending_dispatch'
              : 'alert_sent'
            : 'suppressed';

          let dispatchText = '';
          if (ev.shouldAlert && input.forwardWebhook && webhookUrl) {
            const disp = await callDispatchApi(webhookUrl, {
              readingId,
              deviceId: input.device.id,
              deviceName: input.device.name,
              location: input.device.location,
              pirMotion: input.pirMotion,
              lux: input.lux,
              rawAdc,
              luxThreshold,
              isLowLight,
              triggerCondition,
              severity: ev.severity,
              confidence: ev.confidence,
              aiSummary: ev.reasoning,
              emailSubject: ev.emailSubject,
              chatMessage: ev.chatMessage,
              channels: sanitizeChannels(channels),
              emailRecipient: workflowConfig?.emailRecipient || '',
              chatChannel: workflowConfig?.chatChannel || 'slack',
              chatTarget: workflowConfig?.chatTarget || '',
              note: input.note.trim() || undefined,
            });
            aiDecision = disp.ok ? 'alert_sent' : 'dispatch_failed';
            dispatchText = ` ${disp.message}`;
          }

          try {
            await addDoc(collection(db, 'alerts'), {
              ownerId: uid,
              readingId,
              deviceId: input.device.id,
              deviceName: clampString(input.device.name, 60),
              location: clampString(input.device.location, 80),
              lux: Number(input.lux),
              severity: isValidSeverity(ev.severity) ? ev.severity : 'high',
              confidence: Math.max(0, Math.min(100, Math.round(ev.confidence))),
              aiDecision,
              aiSummary: clampString(ev.reasoning, 600) || 'Evaluated low-light motion event.',
              emailSubject: clampString(ev.emailSubject, 160),
              chatMessage: clampString(ev.chatMessage, 600),
              channelsDispatched: sanitizeChannels(channels),
              status: 'open',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } catch (error) {
            handleFirestoreError(error, OperationType.CREATE, 'alerts');
          }

          summaryNote = ev.shouldAlert
            ? `Reading saved. AI Agent flagged ${ev.severity} alert (${ev.confidence}% confidence).${dispatchText}`
            : `Reading saved. AI Agent evaluated and suppressed alert.${dispatchText}`;
        } else {
          return {
            ok: false,
            message: `Reading saved, but AI evaluation failed: ${evalRes.error}`,
          };
        }
      } else if (input.forwardWebhook && webhookUrl) {
        const disp = await callDispatchApi(webhookUrl, {
          readingId,
          deviceId: input.device.id,
          deviceName: input.device.name,
          location: input.device.location,
          pirMotion: input.pirMotion,
          lux: input.lux,
          rawAdc,
          luxThreshold,
          isLowLight,
          triggerCondition,
          note: input.note.trim() || undefined,
        });
        summaryNote += ` ${disp.message}`;
      }

      return { ok: true, message: summaryNote };
    },
    [uid, user?.email, workflowConfig, callEvaluateApi, callDispatchApi],
  );

  const handleDeleteAccessLog = useCallback(async (logId: string) => {
    try {
      await deleteDoc(doc(db, 'accessLogs', logId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `accessLogs/${logId}`);
    }
  }, []);

  const handleScanRfidCard = useCallback(
    async (input: {
      cardUid: string;
      cardHolder: string;
      location: string;
      attemptTime: string;
      allowedStart: string;
      allowedEnd: string;
      pirMotion: boolean;
      lux: number;
      forwardWebhook: boolean;
    }): Promise<{ ok: boolean; outcome?: 'granted' | 'violation'; message: string }> => {
      if (!uid) return { ok: false, message: 'Please sign in first.' };
      const validationErr = validateAccessLogInput(input);
      if (validationErr) return { ok: false, message: validationErr };

      const granted = isWithinAllowedWindow(
        input.attemptTime,
        input.allowedStart,
        input.allowedEnd,
      );
      const outcome: 'granted' | 'violation' = granted ? 'granted' : 'violation';
      const reason = granted
        ? `Scan at ${input.attemptTime} within allowed hours (${input.allowedStart}-${input.allowedEnd}); PIR & LDR captured.`
        : `Violation: scan at ${input.attemptTime} outside allowed hours (${input.allowedStart}-${input.allowedEnd}).`;

      const luxThreshold = workflowConfig?.luxThreshold ?? 120;
      const webhookUrl = workflowConfig?.webhookUrl?.trim() || '';
      const pirReading = granted ? input.pirMotion : false;
      const luxReading = granted ? Number(input.lux) : 0;

      let n8nTriggered = false;
      let webhookNote = '';

      if (input.forwardWebhook && webhookUrl) {
        const disp = await callDispatchApi(webhookUrl, {
          readingId: `rfid-${Date.now()}`,
          deviceId: devices[0]?.id || 'esp32-rfid-node',
          deviceName: devices[0]?.name || 'ESP32 RFID Node',
          location: clampString(input.location, 80),
          pirMotion: pirReading,
          lux: luxReading,
          rawAdc: luxToAdc(luxReading),
          luxThreshold,
          isLowLight: granted && luxReading <= luxThreshold,
          triggerCondition:
            granted && pirReading && luxReading <= luxThreshold
              ? 'low_light_motion'
              : granted && pirReading
                ? 'daylight_motion'
                : granted && luxReading <= luxThreshold
                  ? 'low_light_idle'
                  : 'normal',
          eventType: granted ? 'rfid_access' : 'rfid_violation',
          cardUid: clampString(input.cardUid, 40),
          cardHolder: clampString(input.cardHolder, 60),
          attemptTime: input.attemptTime,
          allowedWindow: `${input.allowedStart}-${input.allowedEnd}`,
          accessOutcome: outcome,
          wifiConnected: true,
          note: reason,
        });
        n8nTriggered = disp.ok;
        webhookNote = ` ${disp.message}`;
      }

      try {
        await addDoc(collection(db, 'accessLogs'), {
          ownerId: uid,
          cardUid: clampString(input.cardUid, 40),
          cardHolder: clampString(input.cardHolder, 60),
          location: clampString(input.location, 80),
          attemptTime: input.attemptTime,
          allowedStart: input.allowedStart,
          allowedEnd: input.allowedEnd,
          outcome,
          reason: clampString(reason, 180),
          pirMotion: pirReading,
          lux: luxReading,
          wifiConnected: true,
          n8nTriggered,
          createdAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, 'accessLogs');
      }

      if (granted) {
        return {
          ok: true,
          outcome: 'granted',
          message: `Access granted (${input.attemptTime}). PIR: ${pirReading ? 'Motion' : 'Idle'}, LDR: ${luxReading} lux stored in Firebase.${webhookNote}`,
        };
      }
      return {
        ok: true,
        outcome: 'violation',
        message: `Time violation logged at ${input.attemptTime} (outside ${input.allowedStart}-${input.allowedEnd}). Stored in Firebase.${webhookNote}`,
      };
    },
    [uid, workflowConfig, devices, callDispatchApi],
  );

  const activeLabel =
    NAV_ITEMS.find((item) => item.id === section)?.label || 'Overview';

  const openAlertsCount = alerts.filter((a) => a.status === 'open').length;

  return (
    <div className="min-h-screen flex bg-[#F6F7F9] text-[#0F172A]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-60 shrink-0 bg-white border-r border-slate-200 px-4 py-5 sticky top-0 h-screen">
        <div className="px-2 pb-6">
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            LumenWatch
          </span>
        </div>

        <nav className="flex-1 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#0F766E]/10 text-[#0F766E]'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.id === 'alerts' && openAlertsCount > 0 && (
                  <span className="font-mono tabular-nums text-xs text-[#DC2626]">
                    {openAlertsCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="pt-4 border-t border-slate-200 px-2">
          {user ? (
            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-900 truncate">
                {user.displayName || 'Operator'}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {user.email}
              </div>
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex items-center gap-1.5 text-xs text-slate-600 hover:text-slate-900 pt-1 cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              disabled={signingIn || !authReady}
              className="w-full py-2 text-xs font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              {signingIn ? 'Signing in...' : 'Sign in with Google'}
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-white h-full flex flex-col px-4 py-5 border-r border-slate-200">
            <div className="flex items-center justify-between px-2 pb-5">
              <span className="text-lg font-bold tracking-tight text-slate-900">
                LumenWatch
              </span>
              <button
                type="button"
                aria-label="Close navigation"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSection(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium rounded-lg whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-[#0F766E]/10 text-[#0F766E]'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </span>
                    {item.id === 'alerts' && openAlertsCount > 0 && (
                      <span className="font-mono tabular-nums text-xs text-[#DC2626]">
                        {openAlertsCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="pt-4 border-t border-slate-200 px-2">
              {user ? (
                <button
                  type="button"
                  onClick={() => {
                    void logout();
                    setMobileMenuOpen(false);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sign out ({user.email})</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    void signInWithGoogle();
                    setMobileMenuOpen(false);
                  }}
                  className="w-full py-2.5 text-xs font-medium text-white bg-[#0F766E] rounded-lg cursor-pointer"
                >
                  Sign in with Google
                </button>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-8 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-slate-500 truncate">
              <span className="hidden sm:inline">LumenWatch / </span>
              <span className="font-medium text-slate-900">{activeLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {!user && (
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                disabled={signingIn || !authReady}
                className="px-4 py-1.5 text-xs font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {signingIn ? 'Signing in...' : 'Sign in'}
              </button>
            )}
            {user && (
              <button
                type="button"
                onClick={() => setSection('workflow')}
                className="px-4 py-1.5 text-xs font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Export n8n Workflow
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-[1280px] w-full mx-auto space-y-6">
          {(authError || dataError) && (
            <div className="bg-white border border-[#DC2626]/30 rounded-lg px-4 py-3 text-xs text-[#DC2626]">
              {authError || dataError}
            </div>
          )}

          {section === 'overview' && (
            <OverviewSection
              isAuthenticated={Boolean(user)}
              onSignIn={() => void signInWithGoogle()}
              onNavigate={setSection}
              devices={devices}
              readings={readings}
              alerts={alerts}
              accessLogs={accessLogs}
              workflowConfig={workflowConfig}
            />
          )}

          {section === 'access' && (
            <AccessSection
              isAuthenticated={Boolean(user)}
              onSignIn={() => void signInWithGoogle()}
              accessLogs={accessLogs}
              readings={readings}
              alerts={alerts}
              workflowConfig={workflowConfig}
              onScanCard={handleScanRfidCard}
              onDeleteAccessLog={handleDeleteAccessLog}
            />
          )}

          {section === 'telemetry' && (
            <TelemetrySection
              isAuthenticated={Boolean(user)}
              onSignIn={() => void signInWithGoogle()}
              devices={devices}
              readings={readings}
              workflowConfig={workflowConfig}
              onAddDevice={handleAddDevice}
              onDeleteDevice={handleDeleteDevice}
              onLogReading={handleLogReading}
              onDeleteReading={handleDeleteReading}
            />
          )}

          {section === 'workflow' && (
            <WorkflowSection
              isAuthenticated={Boolean(user)}
              onSignIn={() => void signInWithGoogle()}
              userEmail={user?.email || ''}
              workflowConfig={workflowConfig}
              onSaveConfig={handleSaveWorkflowConfig}
              onTestAiAgent={callEvaluateApi}
              onTestWebhook={handleTestWebhook}
            />
          )}

          {section === 'alerts' && (
            <AlertsSection
              isAuthenticated={Boolean(user)}
              onSignIn={() => void signInWithGoogle()}
              alerts={alerts}
              onUpdateStatus={handleUpdateAlertStatus}
              onDeleteAlert={handleDeleteAlert}
            />
          )}

          {section === 'hardware' && (
            <HardwareSection workflowConfig={workflowConfig} />
          )}
        </main>

        <footer className="px-4 sm:px-8 py-5 border-t border-slate-200 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
          <span>LumenWatch · ESP32 RFID Access Control, PIR &amp; LDR Monitoring</span>
          <span>Powered by Firebase Firestore &amp; n8n AI Agent Workflows</span>
        </footer>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FirebaseProvider>
        <DashboardShell />
      </FirebaseProvider>
    </ErrorBoundary>
  );
}
