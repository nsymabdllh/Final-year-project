import type { ChatPlatform, WorkflowConfig } from './types';

export interface N8nWorkflowOptions {
  projectId: string;
  databaseId: string;
  config: Pick<
    WorkflowConfig,
    | 'luxThreshold'
    | 'cooldownSeconds'
    | 'emailEnabled'
    | 'emailRecipient'
    | 'chatEnabled'
    | 'chatChannel'
    | 'chatTarget'
    | 'aiSystemPrompt'
    | 'aiModelName'
  >;
}

function getChatNodeDefinition(
  platform: ChatPlatform,
  target: string,
): Record<string, unknown> {
  const safeTarget = target.trim() || (platform === 'telegram' ? '{{ $env.TELEGRAM_CHAT_ID }}' : '#security-alerts');

  if (platform === 'telegram') {
    return {
      parameters: {
        chatId: safeTarget,
        text: '={{ $json.chatMessage || ("Low-light motion detected at " + $("Firebase Trigger Webhook").item.json.body.event.location + " (" + $("Firebase Trigger Webhook").item.json.body.event.lux + " lux)") }}',
        additionalFields: {
          parse_mode: 'Markdown',
        },
      },
      id: 'node-chat-alert',
      name: 'Send Telegram Alert',
      type: 'n8n-nodes-base.telegram',
      typeVersion: 1.2,
      position: [1300, 380],
    };
  }

  if (platform === 'discord') {
    return {
      parameters: {
        resource: 'message',
        webhookUri: safeTarget.startsWith('https://') ? safeTarget : '={{ $env.DISCORD_WEBHOOK_URL }}',
        content: '={{ $json.chatMessage || ("Low-light motion detected at " + $("Firebase Trigger Webhook").item.json.body.event.location + " (" + $("Firebase Trigger Webhook").item.json.body.event.lux + " lux)") }}',
      },
      id: 'node-chat-alert',
      name: 'Send Discord Alert',
      type: 'n8n-nodes-base.discord',
      typeVersion: 2,
      position: [1300, 380],
    };
  }

  return {
    parameters: {
      select: 'channel',
      channelId: {
        __rl: true,
        value: safeTarget,
        mode: 'name',
      },
      text: '={{ $json.chatMessage || ("Low-light motion detected at " + $("Firebase Trigger Webhook").item.json.body.event.location + " (" + $("Firebase Trigger Webhook").item.json.body.event.lux + " lux)") }}',
    },
    id: 'node-chat-alert',
    name: 'Send Slack Alert',
    type: 'n8n-nodes-base.slack',
    typeVersion: 2.2,
    position: [1300, 380],
  };
}

export function buildN8nWorkflowJson({
  projectId,
  databaseId,
  config,
}: N8nWorkflowOptions): string {
  const chatNode = getChatNodeDefinition(config.chatChannel, config.chatTarget);
  const chatNodeName = String(chatNode.name);

  const nodes: Record<string, unknown>[] = [
    {
      parameters: {
        httpMethod: 'POST',
        path: 'lumenwatch-pir-ldr',
        responseMode: 'onReceived',
        options: {},
      },
      id: 'node-firebase-webhook',
      name: 'Firebase Trigger Webhook',
      type: 'n8n-nodes-base.webhook',
      typeVersion: 2,
      position: [220, 280],
    },
    {
      parameters: {
        conditions: {
          options: {
            caseSensitive: true,
            leftValue: '',
            typeValidation: 'strict',
          },
          conditions: [
            {
              id: 'cond-pir-motion',
              leftValue: '={{ Boolean($json.body?.event?.pirMotion ?? $json.pirMotion) }}',
              rightValue: true,
              operator: {
                type: 'boolean',
                operation: 'equals',
              },
            },
            {
              id: 'cond-ldr-lowlight',
              leftValue: '={{ Number($json.body?.event?.lux ?? $json.lux) }}',
              rightValue: config.luxThreshold,
              operator: {
                type: 'number',
                operation: 'lte',
              },
            },
          ],
          combinator: 'and',
        },
      },
      id: 'node-threshold-filter',
      name: 'Low-Light Motion Filter',
      type: 'n8n-nodes-base.if',
      typeVersion: 2,
      position: [480, 280],
    },
    {
      parameters: {
        promptType: 'define',
        text: '=Evaluate this Firebase sensor event (project: {{ $json.projectId || "' +
          projectId +
          '" }}, database: "' +
          databaseId +
          '"):\n- Device: {{ $json.body?.event?.deviceName ?? $json.deviceName }}\n- Location: {{ $json.body?.event?.location ?? $json.location }}\n- PIR Motion: {{ $json.body?.event?.pirMotion ?? $json.pirMotion }}\n- LDR Lux: {{ $json.body?.event?.lux ?? $json.lux }}\n- Threshold: ' +
          config.luxThreshold +
          ' lux\n- Raw ADC: {{ $json.body?.event?.rawAdc ?? $json.rawAdc }}\n- Note: {{ $json.body?.event?.note ?? "None" }}\n\nReturn strictly valid JSON with keys: shouldAlert (boolean), severity ("low"|"medium"|"high"|"critical"), confidence (0-100), reasoning (string), emailSubject (string), emailBody (string), chatMessage (string).',
        hasOutputParser: true,
        options: {
          systemMessage: config.aiSystemPrompt,
        },
      },
      id: 'node-ai-agent',
      name: 'AI Agent Evaluator',
      type: '@n8n/n8n-nodes-langchain.agent',
      typeVersion: 1.7,
      position: [740, 240],
    },
    {
      parameters: {
        modelName: config.aiModelName || 'models/gemini-2.5-flash',
        options: {
          temperature: 0.2,
        },
      },
      id: 'node-llm-model',
      name: 'AI Language Model',
      type: '@n8n/n8n-nodes-langchain.lmChatGoogleGemini',
      typeVersion: 1,
      position: [700, 460],
    },
    {
      parameters: {
        jsonSchemaExample: JSON.stringify(
          {
            shouldAlert: true,
            severity: 'high',
            confidence: 92,
            reasoning: 'PIR motion triggered while ambient light measured 14 lux (below 120 lux threshold).',
            emailSubject: '[LumenWatch] Low-Light Motion Alert — Entryway',
            emailBody: 'Motion was detected in low-light conditions. Inspect the entryway feed.',
            chatMessage: 'Alert: Motion detected at Entryway in low light (14 lux).',
          },
          null,
          2,
        ),
      },
      id: 'node-output-parser',
      name: 'Structured Output Parser',
      type: '@n8n/n8n-nodes-langchain.outputParserStructured',
      typeVersion: 1.2,
      position: [880, 460],
    },
    {
      parameters: {
        conditions: {
          options: {
            caseSensitive: true,
            leftValue: '',
            typeValidation: 'strict',
          },
          conditions: [
            {
              id: 'cond-should-alert',
              leftValue: '={{ Boolean($json.output?.shouldAlert ?? $json.shouldAlert) }}',
              rightValue: true,
              operator: {
                type: 'boolean',
                operation: 'equals',
              },
            },
          ],
          combinator: 'and',
        },
      },
      id: 'node-alert-router',
      name: 'Should Dispatch Alert?',
      type: 'n8n-nodes-base.if',
      typeVersion: 2,
      position: [1040, 240],
    },
  ];

  const connections: Record<string, unknown> = {
    'Firebase Trigger Webhook': {
      main: [[{ node: 'Low-Light Motion Filter', type: 'main', index: 0 }]],
    },
    'Low-Light Motion Filter': {
      main: [[{ node: 'AI Agent Evaluator', type: 'main', index: 0 }], []],
    },
    'AI Language Model': {
      ai_languageModel: [[{ node: 'AI Agent Evaluator', type: 'ai_languageModel', index: 0 }]],
    },
    'Structured Output Parser': {
      ai_outputParser: [[{ node: 'AI Agent Evaluator', type: 'ai_outputParser', index: 0 }]],
    },
    'AI Agent Evaluator': {
      main: [[{ node: 'Should Dispatch Alert?', type: 'main', index: 0 }]],
    },
  };

  const trueOutputs: Array<{ node: string; type: string; index: number }> = [];

  if (config.emailEnabled) {
    nodes.push({
      parameters: {
        fromEmail: 'alerts@yourdomain.com',
        toEmail: config.emailRecipient || 'operator@yourdomain.com',
        subject: '={{ $json.output?.emailSubject || $json.emailSubject || "[LumenWatch] Low-Light Motion Alert" }}',
        emailFormat: 'text',
        text: '={{ $json.output?.emailBody || $json.emailBody || $json.output?.reasoning || "Motion detected under low-light conditions." }}',
      },
      id: 'node-email-alert',
      name: 'Send Email Alert',
      type: 'n8n-nodes-base.emailSend',
      typeVersion: 2.1,
      position: [1300, 140],
    });
    trueOutputs.push({ node: 'Send Email Alert', type: 'main', index: 0 });
  }

  if (config.chatEnabled) {
    nodes.push(chatNode);
    trueOutputs.push({ node: chatNodeName, type: 'main', index: 0 });
  }

  connections['Should Dispatch Alert?'] = {
    main: [trueOutputs, []],
  };

  const workflow = {
    name: 'LumenWatch — PIR & LDR Low-Light Motion AI Alert',
    nodes,
    connections,
    active: false,
    settings: {
      executionOrder: 'v1',
      saveManualExecutions: true,
      callerPolicy: 'workflowsFromSameOwner',
    },
    meta: {
      firebaseProjectId: projectId,
      firestoreDatabaseId: databaseId,
      luxThreshold: config.luxThreshold,
      cooldownSeconds: config.cooldownSeconds,
    },
  };

  return JSON.stringify(workflow, null, 2);
}

export function buildEsp32Sketch(options: {
  luxThreshold: number;
  webhookUrl: string;
}): string {
  const endpoint =
    options.webhookUrl.trim() ||
    'https://your-n8n-instance.com/webhook/lumenwatch-pir-ldr';

  return `// LumenWatch ESP32 Firmware — Wi-Fi + MFRC522 RFID + HC-SR501 PIR + LDR
// Flow: Init ESP32 -> Wi-Fi -> NTP -> RFID Check -> Time Check -> Grant/Violation
//       -> Read PIR & LDR (if granted) -> Report JSON to n8n / Firebase pipeline.

#include <SPI.h>
#include <MFRC522.h>
#include <WiFi.h>
#include <HTTPClient.h>
#include <time.h>

const char* WIFI_SSID     = "YOUR_WIFI_SSID";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
const char* N8N_WEBHOOK   = "${endpoint}";

const int PIN_RFID_SS  = 5;   // MFRC522 SDA/SS
const int PIN_RFID_RST = 22;  // MFRC522 RST
const int PIN_PIR_OUT  = 27;  // HC-SR501 digital OUT
const int PIN_LDR_ADC  = 34;  // 10k resistor + LDR divider to ADC1_CH6

const int ALLOWED_START_HOUR = 8;   // 08:00
const int ALLOWED_END_HOUR   = 18;  // 18:00
const int LUX_THRESHOLD      = ${options.luxThreshold};

MFRC522 rfid(PIN_RFID_SS, PIN_RFID_RST);

float estimateLux(int rawAdc) {
  float normalized = constrain(rawAdc / 4095.0f, 0.0f, 1.0f);
  return pow(1001.0f, normalized) - 1.0f;
}

String readCardUid() {
  String uid = "";
  for (byte i = 0; i < rfid.uid.size; i++) {
    if (i > 0) uid += ":";
    if (rfid.uid.uidByte[i] < 0x10) uid += "0";
    uid += String(rfid.uid.uidByte[i], HEX);
  }
  uid.toUpperCase();
  return uid;
}

void postEvent(String payload) {
  if (WiFi.status() != WL_CONNECTED) return;
  HTTPClient http;
  http.begin(N8N_WEBHOOK);
  http.addHeader("Content-Type", "application/json");
  int code = http.POST(payload);
  Serial.printf("POST %s -> HTTP %d\\n", payload.c_str(), code);
  http.end();
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_PIR_OUT, INPUT);
  SPI.begin();
  rfid.PCD_Init();

  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  while (WiFi.status() != WL_CONNECTED) {
    delay(400);
    Serial.print(".");
  }
  Serial.println("\\nWi-Fi connected. Syncing NTP time...");
  configTime(0, 0, "pool.ntp.org");
}

void loop() {
  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) {
    delay(150);
    return;
  }

  String cardUid = readCardUid();
  struct tm timeinfo;
  bool hasTime = getLocalTime(&timeinfo);
  int hour = hasTime ? timeinfo.tm_hour : -1;
  bool allowed = (hour >= ALLOWED_START_HOUR && hour < ALLOWED_END_HOUR);

  bool motion = false;
  int rawAdc = 0;
  float lux = 0;
  if (allowed) {
    // Access granted -> read environmental PIR & LDR sensors
    motion = digitalRead(PIN_PIR_OUT) == HIGH;
    rawAdc = analogRead(PIN_LDR_ADC);
    lux = estimateLux(rawAdc);
  }

  String outcome = allowed ? "granted" : "violation";
  String payload = String("{\\"eventType\\":\\"") + (allowed ? "rfid_access" : "rfid_violation") + "\\","
    + "\\"cardUid\\":\\"" + cardUid + "\\","
    + "\\"accessOutcome\\":\\"" + outcome + "\\","
    + "\\"wifiConnected\\":true,"
    + "\\"pirMotion\\":" + (motion ? "true" : "false") + ","
    + "\\"lux\\":" + String(lux, 1) + ","
    + "\\"rawAdc\\":" + String(rawAdc) + ","
    + "\\"isLowLight\\":" + ((lux <= LUX_THRESHOLD) ? "true" : "false") + "}";

  postEvent(payload);
  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();
  delay(1000);
}
`;
}
