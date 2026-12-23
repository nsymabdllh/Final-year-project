import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Mail,
  MessageSquare,
  Play,
  Send,
  Bot,
  Sliders,
  Webhook,
  GitBranch,
} from 'lucide-react';
import { firebaseConfig } from '../lib/firebase';
import { buildN8nWorkflowJson } from '../lib/n8nWorkflow';
import type {
  ChatPlatform,
  DispatchResponse,
  EvaluationResponse,
  WorkflowConfig,
} from '../lib/types';
import {
  CHAT_PLATFORMS,
  DEFAULT_AI_SYSTEM_PROMPT,
  validateWorkflowInput,
} from '../lib/validation';

interface WorkflowSectionProps {
  isAuthenticated: boolean;
  onSignIn: () => void;
  userEmail: string;
  workflowConfig: WorkflowConfig | null;
  onSaveConfig: (
    next: Omit<WorkflowConfig, 'ownerId' | 'createdAt' | 'updatedAt'>,
  ) => Promise<string | null>;
  onTestAiAgent: (payload: {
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
  }) => Promise<{ ok: true; data: EvaluationResponse } | { ok: false; error: string }>;
  onTestWebhook: (
    webhookUrl: string,
    draftConfig: {
      luxThreshold: number;
      emailRecipient: string;
      chatChannel: ChatPlatform;
      chatTarget: string;
    },
  ) => Promise<DispatchResponse>;
}

type NodeId = 'trigger' | 'filter' | 'agent' | 'router' | 'email' | 'chat';

export function WorkflowSection({
  isAuthenticated,
  onSignIn,
  userEmail,
  workflowConfig,
  onSaveConfig,
  onTestAiAgent,
  onTestWebhook,
}: WorkflowSectionProps) {
  const [selectedNode, setSelectedNode] = useState<NodeId>('agent');
  const [luxThreshold, setLuxThreshold] = useState(120);
  const [cooldownSeconds, setCooldownSeconds] = useState(60);
  const [autoEvaluate, setAutoEvaluate] = useState(true);
  const [emailEnabled, setEmailEnabled] = useState(true);
  const [emailRecipient, setEmailRecipient] = useState(userEmail || '');
  const [chatEnabled, setChatEnabled] = useState(true);
  const [chatChannel, setChatChannel] = useState<ChatPlatform>('slack');
  const [chatTarget, setChatTarget] = useState('#security-alerts');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [aiSystemPrompt, setAiSystemPrompt] = useState(DEFAULT_AI_SYSTEM_PROMPT);
  const [aiModelName, setAiModelName] = useState('models/gemini-2.5-flash');

  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedJson, setCopiedJson] = useState(false);

  // Live test state
  const [testLux, setTestLux] = useState(18);
  const [testMotion, setTestMotion] = useState(true);
  const [testingAi, setTestingAi] = useState(false);
  const [aiResult, setAiResult] = useState<EvaluationResponse | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const [testingWebhook, setTestingWebhook] = useState(false);
  const [webhookResult, setWebhookResult] = useState<DispatchResponse | null>(null);

  useEffect(() => {
    if (workflowConfig) {
      setLuxThreshold(workflowConfig.luxThreshold);
      setCooldownSeconds(workflowConfig.cooldownSeconds);
      setAutoEvaluate(workflowConfig.autoEvaluate);
      setEmailEnabled(workflowConfig.emailEnabled);
      setEmailRecipient(workflowConfig.emailRecipient);
      setChatEnabled(workflowConfig.chatEnabled);
      setChatChannel(workflowConfig.chatChannel);
      setChatTarget(workflowConfig.chatTarget);
      setWebhookUrl(workflowConfig.webhookUrl);
      setAiSystemPrompt(workflowConfig.aiSystemPrompt);
      setAiModelName(workflowConfig.aiModelName);
    } else if (userEmail) {
      setEmailRecipient(userEmail);
    }
  }, [workflowConfig, userEmail]);

  const workflowJson = buildN8nWorkflowJson({
    projectId: firebaseConfig.projectId,
    databaseId: firebaseConfig.firestoreDatabaseId,
    config: {
      luxThreshold,
      cooldownSeconds,
      emailEnabled,
      emailRecipient,
      chatEnabled,
      chatChannel,
      chatTarget,
      aiSystemPrompt,
      aiModelName,
    },
  });

  async function handleSave() {
    setSaveMessage(null);
    const validationError = validateWorkflowInput({
      luxThreshold,
      cooldownSeconds,
      emailRecipient,
      chatChannel,
      chatTarget,
      webhookUrl,
      aiSystemPrompt,
      aiModelName,
    });
    if (validationError) {
      setSaveMessage({ ok: false, text: validationError });
      return;
    }
    setSaving(true);
    try {
      const err = await onSaveConfig({
        luxThreshold: Number(luxThreshold),
        cooldownSeconds: Number(cooldownSeconds),
        autoEvaluate,
        emailEnabled,
        emailRecipient: emailRecipient.trim(),
        chatEnabled,
        chatChannel,
        chatTarget: chatTarget.trim(),
        webhookUrl: webhookUrl.trim(),
        aiSystemPrompt: aiSystemPrompt.trim(),
        aiModelName: aiModelName.trim(),
      });
      if (err) {
        setSaveMessage({ ok: false, text: err });
      } else {
        setSaveMessage({ ok: true, text: 'Workflow configuration saved to Firestore.' });
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleCopyJson() {
    try {
      await navigator.clipboard.writeText(workflowJson);
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 2000);
    } catch {
      setCopiedJson(false);
    }
  }

  function handleDownloadJson() {
    const blob = new Blob([workflowJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'lumenwatch-n8n-workflow.json';
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function handleRunAiTest() {
    if (!isAuthenticated) {
      onSignIn();
      return;
    }
    setAiError(null);
    setAiResult(null);
    setTestingAi(true);
    try {
      const res = await onTestAiAgent({
        deviceName: 'Entryway Sensor Node',
        location: 'Main Hallway',
        pirMotion: testMotion,
        lux: testLux,
        rawAdc: Math.round((Math.log10(testLux + 1) / Math.log10(1001)) * 4095),
        luxThreshold,
        emailEnabled,
        emailRecipient,
        chatEnabled,
        chatChannel,
        chatTarget,
        aiSystemPrompt,
      });
      if (res.ok) {
        setAiResult(res.data);
      } else {
        setAiError(res.error);
      }
    } finally {
      setTestingAi(false);
    }
  }

  async function handleSendTestWebhook() {
    if (!isAuthenticated) {
      onSignIn();
      return;
    }
    setWebhookResult(null);
    if (!webhookUrl.trim()) {
      setWebhookResult({
        ok: false,
        message: 'Enter your HTTPS n8n webhook URL in the Firebase Trigger node first.',
      });
      setSelectedNode('trigger');
      return;
    }
    setTestingWebhook(true);
    try {
      const res = await onTestWebhook(webhookUrl.trim(), {
        luxThreshold,
        emailRecipient,
        chatChannel,
        chatTarget,
      });
      setWebhookResult(res);
    } finally {
      setTestingWebhook(false);
    }
  }

  const pipelineNodes: Array<{
    id: NodeId;
    title: string;
    subtitle: string;
    detail: string;
    icon: typeof Webhook;
    enabled?: boolean;
  }> = [
    {
      id: 'trigger',
      title: '1. Firebase Trigger',
      subtitle: 'Webhook POST',
      detail: webhookUrl ? 'Custom HTTPS set' : 'Set n8n URL',
      icon: Webhook,
    },
    {
      id: 'filter',
      title: '2. Light + Motion IF',
      subtitle: 'Threshold gate',
      detail: `Motion & ≤ ${luxThreshold} lux`,
      icon: Sliders,
    },
    {
      id: 'agent',
      title: '3. AI Agent Node',
      subtitle: 'LangChain Agent',
      detail: 'Evaluates risk JSON',
      icon: Bot,
    },
    {
      id: 'router',
      title: '4. Alert Router',
      subtitle: 'IF shouldAlert',
      detail: `Cooldown ${cooldownSeconds}s`,
      icon: GitBranch,
    },
    {
      id: 'email',
      title: '5. Email Alert',
      subtitle: emailEnabled ? 'Enabled' : 'Paused',
      detail: emailRecipient || 'Not set',
      icon: Mail,
      enabled: emailEnabled,
    },
    {
      id: 'chat',
      title: `6. ${chatChannel.charAt(0).toUpperCase() + chatChannel.slice(1)} Alert`,
      subtitle: chatEnabled ? 'Enabled' : 'Paused',
      detail: chatTarget || 'Default channel',
      icon: MessageSquare,
      enabled: chatEnabled,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header + Export Actions */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              n8n AI Agent Workflow Pipeline
            </h2>
            <p className="text-xs text-slate-500 mt-1 max-w-2xl">
              Click any node to configure its threshold, AI Agent system prompt, or alert destination. Export the workflow JSON to import straight into n8n.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyJson()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
            >
              {copiedJson ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedJson ? 'Copied JSON' : 'Copy JSON'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export n8n JSON</span>
            </button>
          </div>
        </div>

        {/* Visual Node Canvas */}
        <div className="pt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
          {pipelineNodes.map((node) => {
            const Icon = node.icon;
            const active = selectedNode === node.id;
            const muted = node.enabled === false;
            return (
              <button
                key={node.id}
                type="button"
                onClick={() => setSelectedNode(node.id)}
                className={`text-left p-4 rounded-xl border transition-colors cursor-pointer flex flex-col gap-2 min-w-0 ${
                  active
                    ? 'border-[#0F766E] bg-[#0F766E]/5'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                } ${muted ? 'opacity-60' : ''}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? 'text-[#0F766E]' : 'text-slate-500'
                    }`}
                  />
                  <span className="text-[11px] text-slate-500 truncate">
                    {node.subtitle}
                  </span>
                </div>
                <div className="text-sm font-semibold text-slate-900 truncate">
                  {node.title}
                </div>
                <div className="text-xs font-mono text-slate-600 truncate">
                  {node.detail}
                </div>
              </button>
            );
          })}
        </div>

        {/* Save + Webhook test bar */}
        <div className="mt-6 pt-5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs">
            {saveMessage ? (
              <span className={saveMessage.ok ? 'text-[#16A34A] font-medium' : 'text-[#DC2626] font-medium'}>
                {saveMessage.text}
              </span>
            ) : webhookResult ? (
              <span className={webhookResult.ok ? 'text-[#16A34A] font-medium' : 'text-[#DC2626] font-medium'}>
                {webhookResult.message}
              </span>
            ) : (
              <span className="text-slate-500">
                Firebase project: <span className="font-mono text-slate-700">{firebaseConfig.projectId}</span>
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleSendTestWebhook()}
              disabled={testingWebhook}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{testingWebhook ? 'Sending...' : 'Test Webhook'}</span>
            </button>
            {isAuthenticated ? (
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={saving}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save Configuration'}
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
              >
                Sign in to Save
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Node Inspector + Live AI Agent Test */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Selected Node Configuration */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="pb-4 border-b border-slate-200">
            <h3 className="text-base font-semibold text-slate-900">
              {selectedNode === 'trigger' && 'Node 1 · Firebase Trigger Webhook'}
              {selectedNode === 'filter' && 'Node 2 · Low-Light Motion Threshold Filter'}
              {selectedNode === 'agent' && 'Node 3 · AI Agent Evaluator'}
              {selectedNode === 'router' && 'Node 4 · Alert Decision Router'}
              {selectedNode === 'email' && 'Node 5 · Automated Email Alert'}
              {selectedNode === 'chat' && 'Node 6 · Automated Chat Alert'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Changes immediately update both live evaluations and the exported n8n workflow JSON.
            </p>
          </div>

          {selectedNode === 'trigger' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  n8n Production Webhook URL (HTTPS)
                </label>
                <input
                  type="url"
                  maxLength={500}
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  placeholder="https://your-n8n.example.com/webhook/lumenwatch-pir-ldr"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F766E]"
                />
                <p className="mt-1.5 text-xs text-slate-500">
                  Leave empty to test locally via the dashboard. For security, outbound dispatch only allows public HTTPS webhook hosts.
                </p>
              </div>
              <div className="p-4 rounded-lg bg-slate-50 text-xs space-y-1.5">
                <div className="font-medium text-slate-800">Connected Firebase Database</div>
                <div className="font-mono text-slate-600">
                  Project: {firebaseConfig.projectId}
                </div>
                <div className="font-mono text-slate-600 break-all">
                  Database: {firebaseConfig.firestoreDatabaseId}
                </div>
              </div>
            </div>
          )}

          {(selectedNode === 'filter' || selectedNode === 'router') && (
            <div className="space-y-5">
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <label className="font-medium text-slate-700">
                    Low-Light Threshold (LDR Lux Cutoff)
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    ≤ {luxThreshold} lux
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={500}
                  step={5}
                  value={Math.min(500, luxThreshold)}
                  onChange={(e) => setLuxThreshold(Number(e.target.value))}
                  className="w-full accent-[#0F766E] cursor-pointer"
                />
                <p className="mt-1 text-xs text-slate-500">
                  Readings below this value combined with PIR motion pass into the AI Agent node. Typical dusk indoor hallways read 40–120 lux.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Alert Cooldown (seconds)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={3600}
                    value={cooldownSeconds}
                    onChange={(e) => setCooldownSeconds(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F766E]"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoEvaluate}
                      onChange={(e) => setAutoEvaluate(e.target.checked)}
                      className="accent-[#0F766E]"
                    />
                    <span>Auto-evaluate low-light motion events</span>
                  </label>
                </div>
              </div>
            </div>
          )}

          {selectedNode === 'agent' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  AI Agent System Prompt
                </label>
                <textarea
                  rows={6}
                  maxLength={1500}
                  value={aiSystemPrompt}
                  onChange={(e) => setAiSystemPrompt(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm leading-relaxed border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F766E]"
                />
                <div className="flex justify-between text-[11px] text-slate-500 mt-1">
                  <span>Used by the live test evaluator and the exported n8n AI Agent node.</span>
                  <span className="font-mono tabular-nums">{aiSystemPrompt.length} / 1500</span>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Exported n8n Language Model Reference
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={aiModelName}
                  onChange={(e) => setAiModelName(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F766E]"
                />
              </div>
            </div>
          )}

          {selectedNode === 'email' && (
            <div className="space-y-4">
              <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={emailEnabled}
                  onChange={(e) => setEmailEnabled(e.target.checked)}
                  className="accent-[#0F766E]"
                />
                <span>Include Email Alert node in workflow</span>
              </label>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Recipient Email Address
                </label>
                <input
                  type="email"
                  maxLength={120}
                  value={emailRecipient}
                  onChange={(e) => setEmailRecipient(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F766E]"
                />
                <p className="mt-1.5 text-xs text-slate-500">
                  After importing the JSON into n8n, attach your SMTP or Gmail credential to the Send Email Alert node.
                </p>
              </div>
            </div>
          )}

          {selectedNode === 'chat' && (
            <div className="space-y-4">
              <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={chatEnabled}
                  onChange={(e) => setChatEnabled(e.target.checked)}
                  className="accent-[#0F766E]"
                />
                <span>Include Chat Alert node in workflow</span>
              </label>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Chat Platform
                </label>
                <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg max-w-sm">
                  {CHAT_PLATFORMS.map((platform) => (
                    <button
                      key={platform}
                      type="button"
                      onClick={() => setChatChannel(platform)}
                      className={`py-1.5 text-xs font-medium rounded-md capitalize transition-colors cursor-pointer whitespace-nowrap ${
                        chatChannel === platform
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {platform}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  {chatChannel === 'telegram'
                    ? 'Telegram Chat ID'
                    : chatChannel === 'discord'
                      ? 'Discord Channel or Webhook Expression'
                      : 'Slack Channel Name'}
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={chatTarget}
                  onChange={(e) => setChatTarget(e.target.value)}
                  placeholder={chatChannel === 'telegram' ? '-1001234567890' : '#security-alerts'}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F766E]"
                />
              </div>
            </div>
          )}
        </section>

        {/* Live AI Agent Dry-Run Panel */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="pb-4 border-b border-slate-200">
            <h3 className="text-base font-semibold text-slate-900">
              Test AI Agent Evaluation
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Preview how the AI Agent node evaluates a sample reading and drafts your Email and Chat alert payloads.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Sample Lux
              </label>
              <input
                type="number"
                min={0}
                max={10000}
                value={testLux}
                onChange={(e) => setTestLux(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F766E]"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                PIR Motion
              </label>
              <select
                value={testMotion ? 'yes' : 'no'}
                onChange={(e) => setTestMotion(e.target.value === 'yes')}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F766E]"
              >
                <option value="yes">Motion detected</option>
                <option value="no">No motion</option>
              </select>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleRunAiTest()}
            disabled={testingAi}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 text-xs font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{testingAi ? 'Evaluating...' : 'Run AI Agent Test'}</span>
          </button>

          {aiError && (
            <p className="text-xs text-[#DC2626] leading-relaxed">{aiError}</p>
          )}

          {aiResult && (
            <div className="pt-3 border-t border-slate-200 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">
                  Decision:{' '}
                  <span className={aiResult.shouldAlert ? 'text-[#DC2626]' : 'text-[#16A34A]'}>
                    {aiResult.shouldAlert ? 'Dispatch Alert' : 'Suppress'}
                  </span>
                </span>
                <span className="font-mono tabular-nums text-slate-600">
                  {aiResult.severity} · {aiResult.confidence}% confidence
                </span>
              </div>
              <p className="text-slate-600 leading-relaxed">{aiResult.reasoning}</p>
              <div className="p-3 bg-slate-50 rounded-lg space-y-1.5">
                <div className="text-slate-500">Email Subject</div>
                <div className="font-medium text-slate-900">{aiResult.emailSubject}</div>
                <div className="text-slate-500 pt-1.5">Chat Alert ({chatChannel})</div>
                <div className="text-slate-800">{aiResult.chatMessage}</div>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Collapsible JSON Preview */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-900">
            Generated n8n Workflow JSON Preview
          </h3>
          <span className="text-xs text-slate-500">
            Import via n8n → Workflows → Import from File
          </span>
        </div>
        <pre className="p-5 max-h-72 overflow-auto text-[11px] font-mono leading-relaxed text-slate-100 bg-[#0F172A]">
          <code>{workflowJson}</code>
        </pre>
      </section>
    </div>
  );
}
