import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import { GoogleGenAI } from '@google/genai';
import { getApp, getApps, initializeApp as initializeAdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as {
  projectId?: string;
  firestoreDatabaseId?: string;
};

if (!firebaseConfig.projectId || firebaseConfig.projectId === 'remixed-project-id') {
  console.warn('Warning: firebase-applet-config.json is missing a provisioned projectId.');
}

const adminApp = getApps().length
  ? getApp()
  : initializeAdminApp({ projectId: firebaseConfig.projectId });

const adminAuth = getAdminAuth(adminApp);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const evaluateSchema = z.object({
  deviceName: z.string().trim().min(1).max(60),
  location: z.string().trim().min(1).max(80),
  pirMotion: z.boolean(),
  lux: z.number().min(0).max(100000),
  rawAdc: z.number().min(0).max(4095),
  luxThreshold: z.number().min(1).max(5000),
  recentMotionCount: z.number().int().min(0).max(500).default(0),
  emailEnabled: z.boolean().default(true),
  emailRecipient: z.string().trim().max(120).default(''),
  chatEnabled: z.boolean().default(true),
  chatChannel: z.enum(['slack', 'telegram', 'discord']).default('slack'),
  chatTarget: z.string().trim().max(120).default(''),
  aiSystemPrompt: z.string().trim().min(10).max(1500),
  note: z.string().trim().max(200).optional(),
});

const dispatchSchema = z.object({
  webhookUrl: z.string().trim().min(8).max(500),
  event: z.object({
    readingId: z.string().trim().min(1).max(128),
    deviceId: z.string().trim().min(1).max(128),
    deviceName: z.string().trim().min(1).max(60),
    location: z.string().trim().min(1).max(80),
    pirMotion: z.boolean(),
    lux: z.number().min(0).max(100000),
    rawAdc: z.number().min(0).max(4095),
    luxThreshold: z.number().min(1).max(5000),
    isLowLight: z.boolean(),
    triggerCondition: z.enum([
      'normal',
      'daylight_motion',
      'low_light_idle',
      'low_light_motion',
    ]),
    severity: z.enum(['low', 'medium', 'high', 'critical']).optional(),
    confidence: z.number().min(0).max(100).optional(),
    aiSummary: z.string().max(600).optional(),
    emailSubject: z.string().max(160).optional(),
    chatMessage: z.string().max(600).optional(),
    channels: z
      .array(z.enum(['email', 'slack', 'telegram', 'discord', 'n8n_webhook']))
      .max(4)
      .optional(),
    emailRecipient: z.string().max(120).optional(),
    chatChannel: z.enum(['slack', 'telegram', 'discord']).optional(),
    chatTarget: z.string().max(120).optional(),
    note: z.string().max(200).optional(),
    eventType: z.enum(['sensor_reading', 'rfid_access', 'rfid_violation']).optional(),
    cardUid: z.string().max(40).optional(),
    cardHolder: z.string().max(60).optional(),
    attemptTime: z.string().max(10).optional(),
    allowedWindow: z.string().max(20).optional(),
    accessOutcome: z.enum(['granted', 'violation']).optional(),
    wifiConnected: z.boolean().optional(),
  }),
});

type AuthenticatedRequest = express.Request & {
  firebaseUser?: {
    uid: string;
    email?: string;
    emailVerified?: boolean;
  };
};

async function requireFirebaseUser(
  req: AuthenticatedRequest,
  res: express.Response,
  next: express.NextFunction,
): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Missing bearer token.' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseUser = {
      uid: decoded.uid,
      email: decoded.email,
      emailVerified: decoded.email_verified,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired Firebase session token.' });
  }
}

function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized.startsWith('::ffff:')) {
    return isPrivateOrReservedIp(normalized.slice(7));
  }
  if (net.isIPv4(normalized)) {
    const parts = normalized.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(normalized)) {
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
    if (normalized.startsWith('fe80:')) return true;
    if (normalized.startsWith('ff')) return true;
    return false;
  }
  return true;
}

async function assertSafeWebhookUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid webhook URL format.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Only HTTPS webhook URLs are allowed.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Webhook URL must not contain embedded credentials.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('Private or local webhook hosts are not permitted.');
  }
  if (net.isIP(hostname) !== 0) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error('Private or loopback IP webhook targets are not permitted.');
    }
    return parsed;
  }
  let records: Array<{ address: string }>;
  try {
    records = await dns.lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new Error('Could not resolve webhook hostname.');
  }
  if (records.length === 0) {
    throw new Error('Webhook hostname resolved to no addresses.');
  }
  for (const record of records) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new Error('Webhook hostname resolves to a restricted network address.');
    }
  }
  return parsed;
}

const evaluationOutputSchema = {
  type: 'object',
  properties: {
    shouldAlert: {
      type: 'boolean',
      description: 'True only when automated email or chat alerts should be dispatched.',
    },
    severity: {
      type: 'string',
      enum: ['low', 'medium', 'high', 'critical'],
      description: 'Risk severity for this PIR motion and LDR light reading.',
    },
    confidence: {
      type: 'number',
      description: 'Confidence score from 0 to 100.',
    },
    reasoning: {
      type: 'string',
      description: 'Concise 1-2 sentence explanation referencing PIR state, lux reading, threshold, and context.',
    },
    emailSubject: {
      type: 'string',
      description: 'Concise alert email subject line under 120 characters.',
    },
    emailBody: {
      type: 'string',
      description: 'Short plain-text email alert body with key sensor details and recommended action.',
    },
    chatMessage: {
      type: 'string',
      description: 'Concise chat notification message suitable for Slack, Telegram, or Discord.',
    },
  },
  required: [
    'shouldAlert',
    'severity',
    'confidence',
    'reasoning',
    'emailSubject',
    'emailBody',
    'chatMessage',
  ],
};

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      projectId: firebaseConfig.projectId ?? '',
      databaseId: firebaseConfig.firestoreDatabaseId ?? '',
    });
  });

  app.post('/api/n8n/evaluate', requireFirebaseUser, async (req: AuthenticatedRequest, res) => {
    const parsed = evaluateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid sensor evaluation payload.',
        details: parsed.error.issues.map((i) => i.message),
      });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'Server AI key is not configured. Check Settings > Secrets.',
      });
      return;
    }

    const d = parsed.data;
    const isLowLight = d.lux <= d.luxThreshold;
    const eventPrompt = [
      'Evaluate this incoming Firebase PIR + LDR sensor reading inside an n8n AI Agent node.',
      `Device: ${d.deviceName}`,
      `Location: ${d.location}`,
      `PIR Motion Detected: ${d.pirMotion ? 'YES' : 'NO'}`,
      `LDR Ambient Light: ${d.lux} lux (raw 12-bit ADC: ${d.rawAdc})`,
      `Configured Low-Light Threshold: ${d.luxThreshold} lux`,
      `Low-Light Condition Active: ${isLowLight ? 'YES' : 'NO'}`,
      `Recent Motion Events (last 10 min): ${d.recentMotionCount}`,
      `Timestamp (UTC): ${new Date().toISOString()}`,
      `Email Alert Channel: ${d.emailEnabled ? `Enabled (${d.emailRecipient || 'not specified'})` : 'Disabled'}`,
      `Chat Alert Channel: ${d.chatEnabled ? `Enabled (${d.chatChannel} -> ${d.chatTarget || 'default channel'})` : 'Disabled'}`,
      d.note ? `Operator Note: ${d.note}` : '',
      'Decide shouldAlert=true specifically if motion is detected in low-light conditions or represents an anomalous dark-zone trigger. Return structured JSON matching the schema.',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: d.aiSystemPrompt,
        input: eventPrompt,
        store: false,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: evaluationOutputSchema,
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'AI evaluation returned an empty response.' });
        return;
      }

      const aiJson = JSON.parse(rawText) as {
        shouldAlert?: boolean;
        severity?: string;
        confidence?: number;
        reasoning?: string;
        emailSubject?: string;
        emailBody?: string;
        chatMessage?: string;
      };

      const validSeverities = new Set(['low', 'medium', 'high', 'critical']);
      const severity = validSeverities.has(String(aiJson.severity))
        ? String(aiJson.severity)
        : d.pirMotion && isLowLight
          ? 'high'
          : 'low';

      const confidence = Math.max(
        0,
        Math.min(100, Math.round(Number(aiJson.confidence ?? 85))),
      );

      res.json({
        shouldAlert: Boolean(aiJson.shouldAlert),
        severity,
        confidence,
        reasoning: String(aiJson.reasoning ?? 'Evaluated against PIR motion and LDR lux threshold.').slice(0, 600),
        emailSubject: String(aiJson.emailSubject ?? `[LumenWatch] ${d.location} Sensor Alert`).slice(0, 160),
        emailBody: String(aiJson.emailBody ?? '').slice(0, 1200),
        chatMessage: String(aiJson.chatMessage ?? '').slice(0, 600),
        evaluator: 'ai_agent',
      });
    } catch (error) {
      const status =
        typeof (error as { status?: number })?.status === 'number'
          ? (error as { status: number }).status
          : 502;
      const msg = error instanceof Error ? error.message : 'Upstream AI evaluation failed.';
      res.status(status >= 400 && status < 600 ? status : 502).json({
        error: msg,
      });
    }
  });

  app.post('/api/n8n/dispatch', requireFirebaseUser, async (req: AuthenticatedRequest, res) => {
    const parsed = dispatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        message: 'Invalid webhook dispatch payload.',
      });
      return;
    }

    let targetUrl: URL;
    try {
      targetUrl = await assertSafeWebhookUrl(parsed.data.webhookUrl);
    } catch (error) {
      res.status(400).json({
        ok: false,
        message: error instanceof Error ? error.message : 'Unsafe webhook URL rejected.',
      });
      return;
    }

    const payload = {
      source: 'lumenwatch',
      sentAt: new Date().toISOString(),
      projectId: firebaseConfig.projectId ?? '',
      databaseId: firebaseConfig.firestoreDatabaseId ?? '',
      triggeredByUid: req.firebaseUser?.uid ?? '',
      event: parsed.data.event,
    };

    const bodyStr = JSON.stringify(payload);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'User-Agent': 'LumenWatch-n8n-Bridge/1.0',
    };

    const signingSecret = process.env.N8N_WEBHOOK_SECRET;
    if (signingSecret) {
      const sig = crypto.createHmac('sha256', signingSecret).update(bodyStr).digest('hex');
      headers['X-LumenWatch-Signature'] = `sha256=${sig}`;
    }

    const startedAt = Date.now();
    try {
      const upstream = await fetch(targetUrl.toString(), {
        method: 'POST',
        headers,
        body: bodyStr,
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      const latencyMs = Date.now() - startedAt;
      if (!upstream.ok) {
        res.status(502).json({
          ok: false,
          statusCode: upstream.status,
          latencyMs,
          message: `n8n webhook returned HTTP ${upstream.status}.`,
        });
        return;
      }
      res.json({
        ok: true,
        statusCode: upstream.status,
        latencyMs,
        message: `Payload delivered to n8n webhook (HTTP ${upstream.status}).`,
      });
    } catch (error) {
      const latencyMs = Date.now() - startedAt;
      res.status(502).json({
        ok: false,
        latencyMs,
        message:
          error instanceof Error && error.name === 'TimeoutError'
            ? 'n8n webhook timed out after 8 seconds.'
            : 'Could not reach the configured n8n webhook URL.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`LumenWatch server running on http://0.0.0.0:${port}`);
  });
}

void startServer();
