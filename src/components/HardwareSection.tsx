import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { buildEsp32Sketch } from '../lib/n8nWorkflow';
import type { WorkflowConfig } from '../lib/types';

interface HardwareSectionProps {
  workflowConfig: WorkflowConfig | null;
}

const PIR_IMAGE = '/src/assets/images/pir_sensor_detail_1798000354363.jpg';
const LDR_IMAGE = '/src/assets/images/ldr_sensor_detail_1798000353549.jpg';

const WIRING_ROWS = [
  { component: 'MFRC522 RFID Reader', pin: 'VCC / GND', target: 'ESP32 3V3 / GND', notes: 'Strictly 3.3V supply (do not use 5V)' },
  { component: 'MFRC522 RFID Reader', pin: 'SDA (SS) / RST', target: 'ESP32 GPIO 5 / GPIO 22', notes: 'SPI chip select and reset line' },
  { component: 'MFRC522 RFID Reader', pin: 'SCK / MOSI / MISO', target: 'ESP32 GPIO 18 / 23 / 19', notes: 'Hardware VSPI bus' },
  { component: 'HC-SR501 PIR Sensor', pin: 'VCC', target: 'ESP32 VIN (5V)', notes: 'Stabilizes internal regulator' },
  { component: 'HC-SR501 PIR Sensor', pin: 'GND', target: 'ESP32 GND', notes: 'Common ground reference' },
  { component: 'HC-SR501 PIR Sensor', pin: 'OUT', target: 'ESP32 GPIO 27', notes: '3.3V logic digital HIGH on motion' },
  { component: 'LDR Photoresistor', pin: 'Leg 1', target: 'ESP32 3V3', notes: 'Top side of voltage divider' },
  { component: 'LDR + 10kΩ Resistor', pin: 'Midpoint', target: 'ESP32 GPIO 34 (ADC1_CH6)', notes: 'Analog reading 0–4095' },
  { component: '10kΩ Pull-Down Resistor', pin: 'Leg 2', target: 'ESP32 GND', notes: 'Completes divider to ground' },
];

export function HardwareSection({ workflowConfig }: HardwareSectionProps) {
  const [copied, setCopied] = useState(false);

  const sketch = buildEsp32Sketch({
    luxThreshold: workflowConfig?.luxThreshold ?? 120,
    webhookUrl: workflowConfig?.webhookUrl ?? '',
  });

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(sketch);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Sensor Visual Reference */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <img
            src={PIR_IMAGE}
            alt="HC-SR501 PIR passive infrared motion sensor close-up"
            referrerPolicy="no-referrer"
            className="w-full h-56 object-cover bg-slate-100"
          />
          <div className="p-5">
            <p className="text-xs text-slate-500">Digital Motion Channel</p>
            <h2 className="mt-1 text-lg font-semibold text-slate-900">
              PIR Motion Sensor (HC-SR501)
            </h2>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Adjust the onboard sensitivity and time-delay potentiometers to tune detection distance (3–7 m) and hold time (3–300 s). Set jumper mode to repeatable trigger (H) for continuous occupancy updates.
            </p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <img
            src={LDR_IMAGE}
            alt="LDR photoresistor light sensor close-up"
            referrerPolicy="no-referrer"
            className="w-full h-56 object-cover bg-slate-100"
          />
          <div className="p-5">
            <p className="text-xs text-slate-500">Analog Light Channel</p>
            <h2 className="mt-1 text-lg font-semibold text-slate-900">
              LDR Photoresistor Divider
            </h2>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Resistance rises sharply in darkness and drops in bright light. Pairing it with a fixed 10kΩ resistor yields a smooth voltage across GPIO 34 so your ESP32 can estimate ambient lux reliably.
            </p>
          </div>
        </div>
      </section>

      {/* Wiring Pinout Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            ESP32 Wiring &amp; Pin Mapping
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Use ADC1 (GPIO 32–39) for the LDR so Wi-Fi stays active without analog read conflicts.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2.5 px-5 font-medium">Component</th>
                <th className="py-2.5 px-3 font-medium">Sensor Pin</th>
                <th className="py-2.5 px-3 font-medium">Board Pin</th>
                <th className="py-2.5 px-5 font-medium">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {WIRING_ROWS.map((row) => (
                <tr key={`${row.component}-${row.pin}`}>
                  <td className="py-2.5 px-5 font-medium text-slate-900">
                    {row.component}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-slate-700">{row.pin}</td>
                  <td className="py-2.5 px-3 font-mono text-[#0F766E]">{row.target}</td>
                  <td className="py-2.5 px-5 text-slate-500">{row.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Arduino / ESP32 Firmware Snippet */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Ready-to-Flash ESP32 Sketch
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Pre-filled with your {workflowConfig?.luxThreshold ?? 120} lux threshold and n8n webhook URL.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy Sketch'}</span>
          </button>
        </div>
        <pre className="p-5 text-xs font-mono leading-relaxed text-slate-100 bg-[#0F172A] overflow-x-auto">
          <code>{sketch}</code>
        </pre>
      </section>
    </div>
  );
}
