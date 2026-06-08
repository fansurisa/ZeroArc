"use client";

import { useEffect, useState } from "react";
import { MODELS, DEFAULT_MODEL } from "@/lib/models";

export default function SettingsPage() {
  const [apiKey, setApiKey] = useState("");
  const [apiKeyHint, setApiKeyHint] = useState("");
  const [hasApiKey, setHasApiKey] = useState(false);
  const [defaultModel, setDefaultModel] = useState(DEFAULT_MODEL);
  const [systemPrompt, setSystemPrompt] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [saved, setSaved] = useState(false);
  const [testing, setTesting] = useState(false);
  const [density, setDensity] = useState(() => {
    if (typeof window !== "undefined")
      return localStorage.getItem("zeroarc_message_density") || "compact";
    return "compact";
  });
  const [shiftEnter, setShiftEnter] = useState(() => {
    if (typeof window !== "undefined")
      return localStorage.getItem("zeroarc_send_shift_enter") === "true";
    return false;
  });
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    msg: string;
  } | null>(null);

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then((s) => {
        setHasApiKey(s.hasApiKey);
        setApiKeyHint(s.apiKeyHint);
        setDefaultModel(s.defaultModel);
        setSystemPrompt(s.systemPrompt);
        setDisplayName(s.displayName);
      });
  }, []);

  function setDensityAndSave(v: string) {
    setDensity(v);
    localStorage.setItem("zeroarc_message_density", v);
  }
  function toggleShiftEnter(v: boolean) {
    setShiftEnter(v);
    localStorage.setItem("zeroarc_send_shift_enter", String(v));
  }

  async function save() {
    await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apiKey, defaultModel, systemPrompt, displayName }),
    });
    setApiKey("");
    setSaved(true);
    setTimeout(() => setSaved(false), 1800);
    const s = await fetch("/api/settings").then((r) => r.json());
    setHasApiKey(s.hasApiKey);
    setApiKeyHint(s.apiKeyHint);
  }

  async function testConnection() {
    setTesting(true);
    setTestResult(null);
    if (apiKey.trim()) await save();
    const r = await fetch("/api/settings/test", { method: "POST" }).then((x) =>
      x.json(),
    );
    setTestResult({
      ok: r.ok,
      msg: r.ok ? "Connected to DeepSeek ✓" : r.error || "Failed",
    });
    setTesting(false);
  }

  return (
    <div className="container">
      <h2>Settings</h2>

      <label>DeepSeek API key</label>
      <input
        className="input"
        type="password"
        placeholder={
          hasApiKey ? `Saved: ${apiKeyHint} (type to replace)` : "sk-..."
        }
        value={apiKey}
        onChange={(e) => setApiKey(e.target.value)}
      />
      <p className="note muted" style={{ marginTop: 6 }}>
        Get one at{" "}
        <a
          href="https://platform.deepseek.com"
          target="_blank"
          style={{ color: "var(--accent)" }}
        >
          platform.deepseek.com
        </a>
        . Stored only on this PC.
      </p>

      <label>Your name</label>
      <input
        className="input"
        placeholder="e.g. Suri"
        value={displayName}
        onChange={(e) => setDisplayName(e.target.value)}
      />

      <label>Default model</label>
      <select
        value={defaultModel}
        onChange={(e) => setDefaultModel(e.target.value)}
      >
        {MODELS.map((m) => (
          <option key={m.id} value={m.id}>
            {m.label}
          </option>
        ))}
      </select>

      <label>Personality / system prompt</label>
      <textarea
        className="textarea"
        placeholder="You are ZeroArc, a helpful, friendly personal AI assistant…"
        value={systemPrompt}
        onChange={(e) => setSystemPrompt(e.target.value)}
      />

      {/* Message density */}
      <label>Message Density</label>
      <select
        value={density}
        onChange={(e) => setDensityAndSave(e.target.value)}
      >
        <option value="compact">Compact (default)</option>
        <option value="comfortable">Comfortable</option>
        <option value="dense">Dense</option>
      </select>
      <p className="note muted" style={{ marginTop: 4 }}>
        Controls chat message spacing and height.
      </p>

      {/* Send behavior toggle */}
      <div className="settings-toggle-row">
        <div>
          <div className="settings-toggle-label">Send with Shift+Enter</div>
          <div className="settings-toggle-desc">
            Shift+Enter sends message. Enter adds a new line.
          </div>
        </div>
        <label className="think-toggle" style={{ cursor: "pointer" }}>
          <span
            className={`think-track${shiftEnter ? " on" : ""}`}
            onClick={() => toggleShiftEnter(!shiftEnter)}
          >
            <span className="think-knob" />
          </span>
        </label>
      </div>

      <div className="row" style={{ marginTop: 18 }}>
        <button className="btn" onClick={save}>
          {saved ? "Saved ✓" : "Save settings"}
        </button>
        <button
          className="btn secondary"
          onClick={testConnection}
          disabled={testing}
        >
          {testing ? "Testing…" : "Test connection"}
        </button>
        {testResult && (
          <span className={testResult.ok ? "ok note" : "err note"}>
            {testResult.msg}
          </span>
        )}
      </div>
    </div>
  );
}
