import type { Timestamp } from 'firebase/firestore';

export type BoardType =
  | 'ESP32'
  | 'Arduino Uno WiFi'
  | 'NodeMCU ESP8266'
  | 'Raspberry Pi Pico W';

export type DeviceStatus = 'active' | 'paused';

export type TriggerCondition =
  | 'normal'
  | 'daylight_motion'
  | 'low_light_idle'
  | 'low_light_motion';

export type ReadingSource = 'hardware' | 'simulator' | 'n8n_replay';

export type AlertSeverity = 'low' | 'medium' | 'high' | 'critical';

export type AlertDecision =
  | 'alert_sent'
  | 'suppressed'
  | 'pending_dispatch'
  | 'dispatch_failed';

export type AlertStatus = 'open' | 'acknowledged' | 'resolved';

export type ChatPlatform = 'slack' | 'telegram' | 'discord';

export type DispatchChannel =
  | 'email'
  | 'slack'
  | 'telegram'
  | 'discord'
  | 'n8n_webhook';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SensorDevice {
  id: string;
  ownerId: string;
  name: string;
  location: string;
  boardType: BoardType;
  pirPin: string;
  ldrPin: string;
  status: DeviceStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SensorReading {
  id: string;
  ownerId: string;
  deviceId: string;
  deviceName: string;
  location: string;
  pirMotion: boolean;
  lux: number;
  rawAdc: number;
  isLowLight: boolean;
  triggerCondition: TriggerCondition;
  source: ReadingSource;
  note?: string;
  createdAt?: Timestamp;
}

export interface AlertEvent {
  id: string;
  ownerId: string;
  readingId: string;
  deviceId: string;
  deviceName: string;
  location: string;
  lux: number;
  severity: AlertSeverity;
  confidence: number;
  aiDecision: AlertDecision;
  aiSummary: string;
  emailSubject: string;
  chatMessage: string;
  channelsDispatched: DispatchChannel[];
  status: AlertStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface WorkflowConfig {
  ownerId: string;
  luxThreshold: number;
  cooldownSeconds: number;
  autoEvaluate: boolean;
  emailEnabled: boolean;
  emailRecipient: string;
  chatEnabled: boolean;
  chatChannel: ChatPlatform;
  chatTarget: string;
  webhookUrl: string;
  aiSystemPrompt: string;
  aiModelName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface EvaluationResponse {
  shouldAlert: boolean;
  severity: AlertSeverity;
  confidence: number;
  reasoning: string;
  emailSubject: string;
  emailBody: string;
  chatMessage: string;
  evaluator: 'ai_agent' | 'rule_fallback';
}

export interface DispatchResponse {
  ok: boolean;
  statusCode?: number;
  latencyMs?: number;
  message: string;
}

export type AccessOutcome = 'granted' | 'violation';

export interface AccessLog {
  id: string;
  ownerId: string;
  cardUid: string;
  cardHolder: string;
  location: string;
  attemptTime: string;
  allowedStart: string;
  allowedEnd: string;
  outcome: AccessOutcome;
  reason: string;
  pirMotion: boolean;
  lux: number;
  wifiConnected: boolean;
  n8nTriggered: boolean;
  createdAt?: Timestamp;
}

export type AppSection =
  | 'overview'
  | 'access'
  | 'telemetry'
  | 'workflow'
  | 'alerts'
  | 'hardware';
