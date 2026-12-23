import type {
  AlertDecision,
  AlertSeverity,
  BoardType,
  ChatPlatform,
  DeviceStatus,
  DispatchChannel,
  TriggerCondition,
} from './types';

export const ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;
export const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const WEBHOOK_URL_PATTERN =
  /^($|https:\/\/[a-zA-Z0-9.\-_:/?#[\]@!$&()*+,;=%]+)$/;

export const BOARD_TYPES: BoardType[] = [
  'ESP32',
  'Arduino Uno WiFi',
  'NodeMCU ESP8266',
  'Raspberry Pi Pico W',
];

export const CHAT_PLATFORMS: ChatPlatform[] = ['slack', 'telegram', 'discord'];

export const ALLOWED_DISPATCH_CHANNELS: DispatchChannel[] = [
  'email',
  'slack',
  'telegram',
  'discord',
  'n8n_webhook',
];

export const DEFAULT_AI_SYSTEM_PROMPT = `You are a security telemetry analyst inside an n8n workflow monitoring paired PIR motion sensors (HC-SR501) and LDR ambient light sensors. Evaluate incoming Firebase events and decide whether to send an automated email or chat alert. Flag motion detected in low-light conditions (lux at or below threshold) as high or critical risk when repeated or occurring in entry zones, explain your reasoning clearly, and draft a concise email subject, email summary, and chat alert message.`;

export function classifyCondition(
  pirMotion: boolean,
  lux: number,
  luxThreshold: number,
): { isLowLight: boolean; triggerCondition: TriggerCondition } {
  const isLowLight = lux <= luxThreshold;
  if (pirMotion && isLowLight) {
    return { isLowLight: true, triggerCondition: 'low_light_motion' };
  }
  if (pirMotion) {
    return { isLowLight: false, triggerCondition: 'daylight_motion' };
  }
  if (isLowLight) {
    return { isLowLight: true, triggerCondition: 'low_light_idle' };
  }
  return { isLowLight: false, triggerCondition: 'normal' };
}

export function luxToAdc(lux: number): number {
  const clamped = Math.max(0, Math.min(100000, lux));
  // Realistic inverse logarithmic mapping for an LDR voltage divider on 12-bit ADC (0..4095)
  const normalized = Math.log10(clamped + 1) / Math.log10(1001);
  return Math.max(0, Math.min(4095, Math.round(normalized * 4095)));
}

export function clampString(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

export function validateDeviceInput(input: {
  name: string;
  location: string;
  boardType: BoardType;
  pirPin: string;
  ldrPin: string;
  status: DeviceStatus;
}): string | null {
  const name = input.name.trim();
  const location = input.location.trim();
  const pirPin = input.pirPin.trim();
  const ldrPin = input.ldrPin.trim();

  if (name.length < 1 || name.length > 60) {
    return 'Device name must be between 1 and 60 characters.';
  }
  if (location.length < 1 || location.length > 80) {
    return 'Location must be between 1 and 80 characters.';
  }
  if (!BOARD_TYPES.includes(input.boardType)) {
    return 'Please select a valid microcontroller board.';
  }
  if (pirPin.length < 1 || pirPin.length > 24) {
    return 'PIR pin must be between 1 and 24 characters.';
  }
  if (ldrPin.length < 1 || ldrPin.length > 24) {
    return 'LDR pin must be between 1 and 24 characters.';
  }
  return null;
}

export function validateReadingInput(input: {
  lux: number;
  rawAdc: number;
  note?: string;
}): string | null {
  if (!Number.isFinite(input.lux) || input.lux < 0 || input.lux > 100000) {
    return 'Lux must be between 0 and 100,000.';
  }
  if (
    !Number.isFinite(input.rawAdc) ||
    input.rawAdc < 0 ||
    input.rawAdc > 4095
  ) {
    return 'Raw ADC must be between 0 and 4095.';
  }
  if (input.note && input.note.trim().length > 200) {
    return 'Note must be 200 characters or fewer.';
  }
  return null;
}

export function validateWorkflowInput(input: {
  luxThreshold: number;
  cooldownSeconds: number;
  emailRecipient: string;
  chatChannel: ChatPlatform;
  chatTarget: string;
  webhookUrl: string;
  aiSystemPrompt: string;
  aiModelName: string;
}): string | null {
  if (
    !Number.isFinite(input.luxThreshold) ||
    input.luxThreshold < 1 ||
    input.luxThreshold > 5000
  ) {
    return 'Low-light threshold must be between 1 and 5,000 lux.';
  }
  if (
    !Number.isFinite(input.cooldownSeconds) ||
    input.cooldownSeconds < 0 ||
    input.cooldownSeconds > 3600
  ) {
    return 'Alert cooldown must be between 0 and 3,600 seconds.';
  }
  const email = input.emailRecipient.trim();
  if (email !== '' && (email.length > 120 || !EMAIL_PATTERN.test(email))) {
    return 'Enter a valid email address (max 120 characters).';
  }
  if (!CHAT_PLATFORMS.includes(input.chatChannel)) {
    return 'Select Slack, Telegram, or Discord as the chat channel.';
  }
  if (input.chatTarget.trim().length > 120) {
    return 'Chat target must be 120 characters or fewer.';
  }
  const url = input.webhookUrl.trim();
  if (url !== '' && (url.length > 500 || !WEBHOOK_URL_PATTERN.test(url))) {
    return 'n8n webhook URL must be empty or use HTTPS.';
  }
  const prompt = input.aiSystemPrompt.trim();
  if (prompt.length < 10 || prompt.length > 1500) {
    return 'AI Agent system prompt must be between 10 and 1,500 characters.';
  }
  if (
    input.aiModelName.trim().length < 1 ||
    input.aiModelName.trim().length > 80
  ) {
    return 'AI model name must be between 1 and 80 characters.';
  }
  return null;
}

export function isValidSeverity(val: string): val is AlertSeverity {
  return ['low', 'medium', 'high', 'critical'].includes(val);
}

export function isValidDecision(val: string): val is AlertDecision {
  return [
    'alert_sent',
    'suppressed',
    'pending_dispatch',
    'dispatch_failed',
  ].includes(val);
}

export function sanitizeChannels(channels: string[]): DispatchChannel[] {
  return channels
    .filter((c): c is DispatchChannel =>
      ALLOWED_DISPATCH_CHANNELS.includes(c as DispatchChannel),
    )
    .slice(0, 4);
}

export const TIME_PATTERN = /^[0-2][0-9]:[0-5][0-9]$/;
export const CARD_UID_PATTERN = /^[a-zA-Z0-9:\-_ ]+$/;

export function timeToMinutes(hhmm: string): number {
  const [hh, mm] = hhmm.split(':').map(Number);
  return hh * 60 + mm;
}

export function isWithinAllowedWindow(
  attemptTime: string,
  allowedStart: string,
  allowedEnd: string,
): boolean {
  const current = timeToMinutes(attemptTime);
  const start = timeToMinutes(allowedStart);
  const end = timeToMinutes(allowedEnd);
  if (start <= end) {
    return current >= start && current <= end;
  }
  // Supports overnight shift windows (e.g. 22:00 to 06:00)
  return current >= start || current <= end;
}

export function validateAccessLogInput(input: {
  cardUid: string;
  cardHolder: string;
  location: string;
  attemptTime: string;
  allowedStart: string;
  allowedEnd: string;
  lux: number;
}): string | null {
  const uid = input.cardUid.trim();
  if (uid.length < 1 || uid.length > 40 || !CARD_UID_PATTERN.test(uid)) {
    return 'Card UID must be 1–40 alphanumeric, colon, space, or hyphen characters.';
  }
  if (input.cardHolder.trim().length < 1 || input.cardHolder.trim().length > 60) {
    return 'Cardholder name must be 1–60 characters.';
  }
  if (input.location.trim().length < 1 || input.location.trim().length > 80) {
    return 'Location must be 1–80 characters.';
  }
  if (
    !TIME_PATTERN.test(input.attemptTime) ||
    !TIME_PATTERN.test(input.allowedStart) ||
    !TIME_PATTERN.test(input.allowedEnd)
  ) {
    return 'Times must use valid 24-hour HH:MM format.';
  }
  if (!Number.isFinite(input.lux) || input.lux < 0 || input.lux > 100000) {
    return 'Lux must be between 0 and 100,000.';
  }
  return null;
}
