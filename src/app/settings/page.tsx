"use client";

import { useEffect, useRef, useState } from "react";
import { MODELS, DEFAULT_MODEL } from "@/lib/models";
import { importLocalStorageNotes } from "@/lib/daily-notes";

const SECTION_IDS = [
  "settings-profile",
  "settings-daily-notes",
  "settings-ai-provider",
  "settings-chat-behavior",
  "settings-telegram",
  "settings-web-search",
  "settings-ollama",
  "settings-mimo",
] as const;

type SectionId = (typeof SECTION_IDS)[number];

const SECTION_LABELS: Record<SectionId, string> = {
  "settings-profile": "Profile",
  "settings-daily-notes": "Daily Notes",
  "settings-ai-provider": "AI Provider",
  "settings-chat-behavior": "Chat Behavior",
  "settings-telegram": "Telegram",
  "settings-web-search": "Web Search",
  "settings-ollama": "Ollama",
  "settings-mimo": "MiMo",
};

const DEFAULT_MIMO_BASE_URL = "https://api.xiaomimimo.com/v1";
const DEFAULT_MIMO_MODEL = "mimo-v2.5-pro";

export default function SettingsPage() {
  const [apiKey, setApiKey] = useState("");
  const [apiKeyHint, setApiKeyHint] = useState("");
  const [hasApiKey, setHasApiKey] = useState(false);
  const [defaultModel, setDefaultModel] = useState(DEFAULT_MODEL);
  const [systemPrompt, setSystemPrompt] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [vaultPath, setVaultPath] = useState("");
  const [dailyFormat, setDailyFormat] = useState("");
  const [attachmentFolder, setAttachmentFolder] = useState("");
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<string | null>(null);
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
    provider?: string;
  } | null>(null);

  // ── AI Provider state ──────────────────────────────────────────────────
  const [aiProvider, setAiProvider] = useState("deepseek");
  const [deepseekModel, setDeepseekModel] = useState(DEFAULT_MODEL);
  const [ollamaBaseUrl, setOllamaBaseUrl] = useState("http://localhost:11434");
  const [ollamaModel, setOllamaModel] = useState("gemma3:4b");
  const [ollamaModels, setOllamaModels] = useState<string[]>([]);
  const [ollamaStatus, setOllamaStatus] = useState<{
    running: boolean;
    version?: string;
    error?: string;
  } | null>(null);
  const [ollamaModelsError, setOllamaModelsError] = useState<string | null>(
    null,
  );

  // ── MiMo settings state ────────────────────────────────────────────────
  const [mimoApiKey, setMimoApiKey] = useState("");
  const [hasMimoKey, setHasMimoKey] = useState(false);
  const [mimoKeyHint, setMimoKeyHint] = useState("");
  const [mimoBaseUrl, setMimoBaseUrl] = useState(DEFAULT_MIMO_BASE_URL);
  const [mimoModel, setMimoModel] = useState(DEFAULT_MIMO_MODEL);
  const [mimoModels, setMimoModels] = useState<string[]>([]);
  const [mimoModelsError, setMimoModelsError] = useState<string | null>(null);

  // ── Telegram settings state ────────────────────────────────────────────
  const [telegramEnabled, setTelegramEnabled] = useState(false);
  const [telegramToken, setTelegramToken] = useState("");
  const [telegramTokenHint, setTelegramTokenHint] = useState("");
  const [telegramAllowedIds, setTelegramAllowedIds] = useState("");
  const [testingTelegram, setTestingTelegram] = useState(false);
  const [telegramTestResult, setTelegramTestResult] = useState<{
    ok: boolean;
    botUsername?: string;
    error?: string;
  } | null>(null);
  const [telegramStatus, setTelegramStatus] = useState<string>("disabled");

  // ── Web search settings state ──────────────────────────────────────────
  const [webSearchEnabled, setWebSearchEnabled] = useState("true");
  const [webSearchAuto, setWebSearchAuto] = useState("true");
  const [webSearchProvider, setWebSearchProvider] = useState("duckduckgo");
  const [webSearchMaxResults, setWebSearchMaxResults] = useState("5");
  const [webSearchMaxPages, setWebSearchMaxPages] = useState("3");
  const [webSearchTimeout, setWebSearchTimeout] = useState("10");

  // ── Quick Access active section tracking ─────────────────────────────
  const [activeSection, setActiveSection] = useState<SectionId | null>(null);
  const sectionRefs = useRef<Map<SectionId, HTMLElement>>(new Map());

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setActiveSection(entry.target.id as SectionId);
          }
        }
      },
      { rootMargin: "-80px 0px -60% 0px", threshold: 0 },
    );

    const currentRefs = sectionRefs.current;
    const els: HTMLElement[] = [];
    for (const id of SECTION_IDS) {
      const el = currentRefs.get(id);
      if (el) {
        observer.observe(el);
        els.push(el);
      }
    }

    return () => {
      for (const el of els) observer.unobserve(el);
    };
  }, [aiProvider]);

  // Handle hash navigation on mount
  useEffect(() => {
    const hash = window.location.hash;
    if (hash) {
      const id = hash.replace("#", "");
      setTimeout(() => {
        document
          .getElementById(id)
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 300);
    }
  }, []);

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then((s) => {
        setHasApiKey(s.hasApiKey);
        setApiKeyHint(s.apiKeyHint);
        setDefaultModel(s.deepseekDefaultModel || s.defaultModel);
        setSystemPrompt(s.systemPrompt);
        setDisplayName(s.displayName);
        setVaultPath(s.dailyNotesVaultPath || "");
        setDailyFormat(s.dailyNotesFormat || "");
        setAttachmentFolder(s.dailyNotesAttachmentFolder || "");
        setTelegramEnabled(s.telegramEnabled);
        setTelegramTokenHint(s.telegramTokenHint);
        setTelegramAllowedIds(s.telegramAllowedChatIds);

        // AI Provider settings
        setAiProvider(s.aiProvider || "deepseek");
        setDeepseekModel(s.deepseekDefaultModel || DEFAULT_MODEL);
        setOllamaBaseUrl(s.ollamaBaseUrl || "http://localhost:11434");
        setOllamaModel(s.ollamaDefaultModel || "gemma3:4b");

        // MiMo settings
        setHasMimoKey(s.hasMimoKey);
        setMimoKeyHint(s.mimoKeyHint);
        setMimoBaseUrl(s.mimoBaseUrl || DEFAULT_MIMO_BASE_URL);
        setMimoModel(s.mimoDefaultModel || DEFAULT_MIMO_MODEL);

        // Web search settings
        setWebSearchEnabled(s.webSearchEnabled || "true");
        setWebSearchAuto(s.webSearchAuto || "true");
        setWebSearchProvider(s.webSearchProvider || "duckduckgo");
        setWebSearchMaxResults(s.webSearchMaxResults || "5");
        setWebSearchMaxPages(s.webSearchMaxPages || "3");
        setWebSearchTimeout(s.webSearchTimeout || "10");
      });

    // Fetch Telegram polling status independently
    refreshTelegramStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Ollama status polling ──────────────────────────────────────────────
  useEffect(() => {
    if (aiProvider !== "ollama") return;
    fetch("/api/ollama/status")
      .then((r) => r.json())
      .then(setOllamaStatus)
      .catch(() => setOllamaStatus(null));
  }, [aiProvider]);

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
      body: JSON.stringify({
        apiKey,
        defaultModel: deepseekModel,
        systemPrompt,
        displayName,
        dailyNotesVaultPath: vaultPath,
        dailyNotesFormat: dailyFormat,
        dailyNotesAttachmentFolder: attachmentFolder,
        aiProvider,
        deepseekDefaultModel: deepseekModel,
        ollamaBaseUrl,
        ollamaDefaultModel: ollamaModel,
        mimoApiKey,
        mimoBaseUrl,
        mimoDefaultModel: mimoModel,
        telegramEnabled,
        telegramToken,
        telegramAllowedChatIds: telegramAllowedIds,
        webSearchEnabled,
        webSearchAuto,
        webSearchProvider,
        webSearchMaxResults,
        webSearchMaxPages,
        webSearchTimeout,
      }),
    });
    setApiKey("");
    setMimoApiKey("");
    setTelegramToken("");
    setSaved(true);
    setTimeout(() => setSaved(false), 1800);
    const s = await fetch("/api/settings").then((r) => r.json());
    setHasApiKey(s.hasApiKey);
    setApiKeyHint(s.apiKeyHint);
    setTelegramTokenHint(s.telegramTokenHint);
    setTelegramAllowedIds(s.telegramAllowedChatIds);
    setHasMimoKey(s.hasMimoKey);
    setMimoKeyHint(s.mimoKeyHint);

    // Refresh Telegram polling status after save (auto-start/stop may have run)
    await refreshTelegramStatus();
  }

  async function savePartialSettings(body: Record<string, string>) {
    await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  async function importBrowserNotes() {
    setImporting(true);
    setImportResult(null);
    // Persist the vault path first so the import writes to the right folder.
    await savePartialSettings({ dailyNotesVaultPath: vaultPath });
    try {
      const { days, images } = await importLocalStorageNotes();
      setImportResult(
        days === 0
          ? "No browser notes found to import."
          : `Imported ${days} note section${days === 1 ? "" : "s"}` +
              (images ? ` and ${images} image${images === 1 ? "" : "s"}` : "") +
              " into the vault.",
      );
    } catch {
      setImportResult("Import failed. Check the vault path and try again.");
    }
    setImporting(false);
  }

  async function testConnection() {
    setTesting(true);
    setTestResult(null);
    if (apiKey.trim()) await save();
    const r = await fetch("/api/settings/test", { method: "POST" }).then((x) =>
      x.json(),
    );
    const providerName =
      r.provider === "ollama"
        ? "Ollama"
        : r.provider === "mimo"
          ? "MiMo"
          : "DeepSeek";
    setTestResult({
      ok: r.ok,
      msg: r.ok ? `Connected to ${providerName} ✓` : r.error || "Failed",
      provider: r.provider,
    });
    setTesting(false);
  }

  // ── Ollama helpers ─────────────────────────────────────────────────────
  async function refreshOllamaModels() {
    setOllamaModelsError(null);
    await savePartialSettings({
      ollamaBaseUrl,
      ollamaDefaultModel: ollamaModel,
    });

    const r = await fetch("/api/ollama/models").then((x) => x.json());
    if (r.error) {
      setOllamaModelsError(r.error);
      setOllamaModels([]);
    } else {
      const models = (r.models || []).map((m: { name: string }) => m.name);
      setOllamaModels(models);
      const nextModel = models.includes(ollamaModel) ? ollamaModel : models[0];
      if (nextModel) {
        setOllamaModel(nextModel);
        await savePartialSettings({
          ollamaBaseUrl,
          ollamaDefaultModel: nextModel,
        });
      }
      setOllamaModelsError(null);
    }
  }

  // ── MiMo helpers ─────────────────────────────────────────────────────
  async function refreshMimoModels() {
    setMimoModelsError(null);
    try {
      const settingsBody: Record<string, string> = {
        mimoBaseUrl,
        mimoDefaultModel: mimoModel,
      };
      if (mimoApiKey.trim()) settingsBody.mimoApiKey = mimoApiKey.trim();
      await savePartialSettings(settingsBody);

      const r = await fetch("/api/mimo/models").then((x) => x.json());
      if (r.supported && r.models?.length > 0) {
        const models = r.models as string[];
        setMimoModels(models);
        const nextModel = models.includes(mimoModel) ? mimoModel : models[0];
        if (nextModel) {
          setMimoModel(nextModel);
          await savePartialSettings({
            mimoBaseUrl,
            mimoDefaultModel: nextModel,
          });
        }
        setMimoModelsError(null);
      } else {
        setMimoModels([]);
        setMimoModelsError(
          r.error || "Model listing not supported. Enter model name manually.",
        );
      }
    } catch {
      setMimoModels([]);
      setMimoModelsError("Cannot reach MiMo. Enter model name manually.");
    }
  }

  async function testMimoConnection() {
    setTesting(true);
    setTestResult(null);
    await save();
    const r = await fetch("/api/mimo/test", { method: "POST" }).then((x) =>
      x.json(),
    );
    if (r.ok) {
      setTestResult({
        ok: true,
        msg: "Connected to MiMo \u2713",
        provider: "mimo",
      });
      await refreshMimoModels();
    } else {
      setTestResult({
        ok: false,
        msg: r.error || "Test failed",
        provider: "mimo",
      });
    }
    setTesting(false);
  }

  // ── Telegram helpers ───────────────────────────────────────────────────
  async function testOllamaConnection() {
    setTesting(true);
    setTestResult(null);
    if (ollamaBaseUrl.trim()) await save();
    const r = await fetch("/api/ollama/test", { method: "POST" }).then((x) =>
      x.json(),
    );
    if (r.ok) {
      setTestResult({
        ok: true,
        msg: `Connected to Ollama v${r.version} — ${r.modelCount} models installed ✓`,
        provider: "ollama",
      });
      setOllamaStatus({ running: true, version: r.version });
      await refreshOllamaModels();
    } else {
      setTestResult({
        ok: false,
        msg: r.error || "Test failed",
        provider: "ollama",
      });
      setOllamaStatus({ running: false, error: r.error });
    }
    setTesting(false);
  }

  // ── Telegram helpers ───────────────────────────────────────────────────
  async function testTelegram() {
    setTestingTelegram(true);
    setTelegramTestResult(null);
    if (telegramToken.trim()) await save();
    const r = await fetch("/api/telegram/test", { method: "POST" }).then((x) =>
      x.json(),
    );
    setTelegramTestResult({
      ok: r.ok,
      botUsername: r.botUsername,
      error: r.error,
    });
    setTelegramStatus(r.status?.state || "disabled");
    setTestingTelegram(false);
  }

  async function refreshTelegramStatus() {
    try {
      const r = await fetch("/api/telegram/status").then((x) => x.json());
      setTelegramStatus(r.state || "disabled");
    } catch {
      // ignore fetch errors
    }
  }

  async function startTelegram() {
    if (telegramToken.trim()) await save();
    await fetch("/api/telegram/start", { method: "POST" });
    await refreshTelegramStatus();
  }

  async function stopTelegram() {
    await fetch("/api/telegram/stop", { method: "POST" });
    await refreshTelegramStatus();
  }

  function scrollToSection(id: SectionId) {
    const el = sectionRefs.current.get(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      window.history.replaceState(null, "", `#${id}`);
    }
  }

  return (
    <div className="container">
      <h2>Settings</h2>

      <div className="settings-layout">
        {/* ── Quick Access (sticky left sidebar) ──────────────────────── */}
        <nav className="settings-quick-nav" aria-label="Settings quick access">
          <div className="sqn-title">Quick access</div>
          {SECTION_IDS.filter((id) => {
            if (id === "settings-ollama") return aiProvider === "ollama";
            if (id === "settings-mimo") return aiProvider === "mimo";
            return true;
          }).map((id) => (
            <button
              key={id}
              className={`sqn-item${activeSection === id ? " active" : ""}`}
              onClick={() => scrollToSection(id)}
              type="button"
              aria-current={activeSection === id ? "true" : undefined}
            >
              {SECTION_LABELS[id]}
            </button>
          ))}
        </nav>

        {/* ── Settings content ───────────────────────────────────────── */}
        <div className="settings-content">
          {/* ── Profile (API key, name, personality) ─────────────────────── */}
          <section
            id="settings-profile"
            ref={(el) => {
              if (el) sectionRefs.current.set("settings-profile", el);
            }}
            className="settings-section"
          >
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

            {/* ── Personality ──────────────────────────────────────────────── */}
            <label>Personality / system prompt</label>
            <textarea
              className="textarea"
              placeholder="You are ZeroArc, a helpful, friendly personal AI assistant…"
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
            />
          </section>

          {/* ── Daily Notes (Obsidian vault) ───────────────────────────────── */}
          <section
            id="settings-daily-notes"
            ref={(el) => {
              if (el) sectionRefs.current.set("settings-daily-notes", el);
            }}
            className="settings-section"
          >
            <hr
              style={{ margin: "28px 0 20px", borderColor: "var(--border)" }}
            />
            <h3 style={{ marginBottom: 16 }}>Daily Notes</h3>

            <label>Obsidian vault folder</label>
            <input
              className="input"
              placeholder="e.g. D:\Documents\Obsidian\my-vault (blank = data/vault)"
              value={vaultPath}
              onChange={(e) => setVaultPath(e.target.value)}
            />
            <p className="note muted" style={{ marginTop: 6 }}>
              Point this at your Obsidian vault. Daily Notes are saved as Markdown
              files; edits sync both ways. Leave blank to use{" "}
              <code>data/vault</code> inside the app.
            </p>

            <label>Daily note path format</label>
            <input
              className="input"
              placeholder="[Daily Notes]/YYYY/MM - MMMM/DD - dddd, DD MMMM YYYY"
              value={dailyFormat}
              onChange={(e) => setDailyFormat(e.target.value)}
            />
            <p className="note muted" style={{ marginTop: 6 }}>
              The path + filename pattern (Obsidian/moment tokens; <code>[…]</code>{" "}
              is literal). Leave blank to auto-detect from your vault&apos;s{" "}
              <code>.obsidian/daily-notes.json</code>. The <code>.md</code>{" "}
              extension is added automatically.
            </p>

            <label>Attachment folder</label>
            <input
              className="input"
              placeholder="Attachments (blank = auto-detect)"
              value={attachmentFolder}
              onChange={(e) => setAttachmentFolder(e.target.value)}
            />
            <p className="note muted" style={{ marginTop: 6 }}>
              Vault-relative folder where pasted images are saved, embedded as{" "}
              <code>![[name.png]]</code>. Leave blank to auto-detect from your
              vault&apos;s Obsidian settings. Multiple labels per day appear as{" "}
              <code>## Section</code> headings; a single-label day stays plain
              text. Remember to Save after changing these.
            </p>

            <div style={{ marginTop: 14 }}>
              <button
                className="btn secondary"
                onClick={importBrowserNotes}
                disabled={importing}
              >
                {importing ? "Importing…" : "Import existing browser notes"}
              </button>
              {importResult && (
                <p className="note muted" style={{ marginTop: 8 }}>
                  {importResult}
                </p>
              )}
            </div>
            <p className="note muted" style={{ marginTop: 6 }}>
              One-time: copies notes previously saved in this browser into the
              vault as .md files. Safe to skip if you have none.
            </p>
          </section>

          {/* ── AI Provider ────────────────────────────────────────────────── */}
          <section
            id="settings-ai-provider"
            ref={(el) => {
              if (el) sectionRefs.current.set("settings-ai-provider", el);
            }}
            className="settings-section"
          >
            <hr
              style={{ margin: "28px 0 20px", borderColor: "var(--border)" }}
            />
            <h3 style={{ marginBottom: 16 }}>AI Provider</h3>

            <label>Default provider</label>
            <select
              value={aiProvider}
              onChange={(e) => setAiProvider(e.target.value)}
            >
              <option value="deepseek">DeepSeek (cloud)</option>
              <option value="ollama">Ollama Local</option>
              <option value="mimo">Xiaomi MiMo (cloud API)</option>
            </select>
            <p className="note muted" style={{ marginTop: 6 }}>
              Choose which AI to use for chat. DeepSeek and MiMo run in the
              cloud; Ollama runs entirely on this PC.
            </p>

            {/* ── DeepSeek settings (shown when DeepSeek is selected) ──────── */}
            {aiProvider === "deepseek" && (
              <>
                <label>DeepSeek model</label>
                <select
                  value={deepseekModel}
                  onChange={async (e) => {
                    const model = e.target.value;
                    setDeepseekModel(model);
                    await savePartialSettings({
                      defaultModel: model,
                      deepseekDefaultModel: model,
                    });
                  }}
                >
                  {MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </>
            )}

            {/* ── Ollama settings (shown when Ollama is selected) ──────────── */}
            {aiProvider === "ollama" && (
              <section
                id="settings-ollama"
                ref={(el) => {
                  if (el) sectionRefs.current.set("settings-ollama", el);
                }}
                className="settings-section"
              >
                <label>Ollama base URL</label>
                <input
                  className="input"
                  placeholder="http://localhost:11434"
                  value={ollamaBaseUrl}
                  onChange={(e) => setOllamaBaseUrl(e.target.value)}
                />
                <p className="note muted" style={{ marginTop: 6 }}>
                  Default is http://localhost:11434. Change only if Ollama runs
                  on another port or machine.
                </p>

                <label>Ollama model</label>
                {ollamaModels.length > 0 ? (
                  <select
                    value={ollamaModel}
                    onChange={async (e) => {
                      const model = e.target.value;
                      setOllamaModel(model);
                      await savePartialSettings({
                        ollamaBaseUrl,
                        ollamaDefaultModel: model,
                      });
                    }}
                  >
                    {ollamaModels.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                    {/* Allow manual model name if not in the list */}
                    {!ollamaModels.includes(ollamaModel) && ollamaModel && (
                      <option value={ollamaModel}>
                        {ollamaModel} (custom)
                      </option>
                    )}
                  </select>
                ) : (
                  <input
                    className="input"
                    placeholder="gemma3:4b"
                    value={ollamaModel}
                    onChange={(e) => setOllamaModel(e.target.value)}
                    onBlur={() =>
                      savePartialSettings({
                        ollamaBaseUrl,
                        ollamaDefaultModel: ollamaModel,
                      })
                    }
                  />
                )}
                <p className="note muted" style={{ marginTop: 6 }}>
                  Type a model name or refresh to see installed models.
                </p>

                {/* ── Ollama status ─────────────────────────────────────── */}
                {ollamaStatus && (
                  <p
                    className="note"
                    style={{
                      marginTop: 8,
                      padding: "10px 12px",
                      borderRadius: "var(--radius-sm)",
                      background: ollamaStatus.running
                        ? "var(--panel-2)"
                        : "var(--danger-bg)",
                      border: ollamaStatus.running
                        ? "1px solid var(--border)"
                        : "1px solid var(--danger)",
                      color: "var(--text)",
                    }}
                  >
                    {ollamaStatus.running ? (
                      <>
                        ✅ Ollama is running
                        {ollamaStatus.version && ` (v${ollamaStatus.version})`}
                      </>
                    ) : (
                      <>
                        ⚠️ {ollamaStatus.error || "Ollama is not running."}{" "}
                        Start Ollama, then click Test Ollama.
                      </>
                    )}
                  </p>
                )}

                {ollamaModelsError && (
                  <p
                    className="note"
                    style={{
                      marginTop: 8,
                      padding: "10px 12px",
                      borderRadius: "var(--radius-sm)",
                      background: "var(--danger-bg)",
                      border: "1px solid var(--danger)",
                      color: "var(--text)",
                    }}
                  >
                    ⚠️ {ollamaModelsError}
                  </p>
                )}

                {!ollamaStatus?.running &&
                  ollamaModels.length === 0 &&
                  !ollamaModelsError && (
                    <p
                      className="note muted"
                      style={{
                        marginTop: 8,
                        padding: "10px 12px",
                        borderRadius: "var(--radius-sm)",
                        background: "var(--panel-2)",
                        border: "1px solid var(--border)",
                      }}
                    >
                      <strong>No models detected.</strong> Pull a model first:
                      <br />
                      <code
                        style={{
                          display: "inline-block",
                          marginTop: 4,
                          padding: "4px 8px",
                          background: "var(--panel)",
                          borderRadius: "var(--radius-sm)",
                          fontSize: "0.85em",
                        }}
                      >
                        ollama pull gemma3:4b
                      </code>{" "}
                      (lighter — ~3 GB)
                      <br />
                      <code
                        style={{
                          display: "inline-block",
                          marginTop: 4,
                          padding: "4px 8px",
                          background: "var(--panel)",
                          borderRadius: "var(--radius-sm)",
                          fontSize: "0.85em",
                        }}
                      >
                        ollama pull gemma3:12b
                      </code>{" "}
                      (stronger — ~8 GB)
                    </p>
                  )}

                <div className="row" style={{ marginTop: 12 }}>
                  <button
                    className="btn secondary"
                    onClick={refreshOllamaModels}
                    type="button"
                  >
                    Refresh local models
                  </button>
                  <button
                    className="btn secondary"
                    onClick={testOllamaConnection}
                    disabled={testing}
                  >
                    {testing ? "Testing…" : "Test Ollama"}
                  </button>
                </div>
              </section>
            )}

            {/* ── MiMo settings (shown when MiMo is selected) ──────────── */}
            {aiProvider === "mimo" && (
              <section
                id="settings-mimo"
                ref={(el) => {
                  if (el) sectionRefs.current.set("settings-mimo", el);
                }}
                className="settings-section"
              >
                <label>MiMo API key</label>
                <input
                  className="input"
                  type="password"
                  placeholder={
                    hasMimoKey
                      ? `Saved: ${mimoKeyHint} (type to replace)`
                      : "Paste your MiMo API key"
                  }
                  value={mimoApiKey}
                  onChange={(e) => setMimoApiKey(e.target.value)}
                />
                <p className="note muted" style={{ marginTop: 6 }}>
                  Paste your Xiaomi MiMo API key. Stored only on this PC.
                </p>

                <label>MiMo base URL</label>
                <input
                  className="input"
                  placeholder={DEFAULT_MIMO_BASE_URL}
                  value={mimoBaseUrl}
                  onChange={(e) => setMimoBaseUrl(e.target.value)}
                />
                <p className="note muted" style={{ marginTop: 6 }}>
                  Default is {DEFAULT_MIMO_BASE_URL}. The app accepts the URL
                  with or without /v1.
                </p>

                <label>MiMo model</label>
                {mimoModels.length > 0 ? (
                  <select
                    value={mimoModel}
                    onChange={async (e) => {
                      const model = e.target.value;
                      setMimoModel(model);
                      await savePartialSettings({
                        mimoBaseUrl,
                        mimoDefaultModel: model,
                      });
                    }}
                  >
                    {mimoModels.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                    {!mimoModels.includes(mimoModel) && mimoModel && (
                      <option value={mimoModel}>{mimoModel} (custom)</option>
                    )}
                  </select>
                ) : (
                  <input
                    className="input"
                    placeholder={DEFAULT_MIMO_MODEL}
                    value={mimoModel}
                    onChange={(e) => setMimoModel(e.target.value)}
                    onBlur={() =>
                      savePartialSettings({
                        mimoBaseUrl,
                        mimoDefaultModel: mimoModel,
                      })
                    }
                  />
                )}
                <p className="note muted" style={{ marginTop: 6 }}>
                  Enter a model name manually or click Refresh to fetch models
                  and save the default automatically. Default:{" "}
                  {DEFAULT_MIMO_MODEL}.
                </p>

                {mimoModelsError && (
                  <p
                    className="note"
                    style={{
                      marginTop: 8,
                      padding: "10px 12px",
                      borderRadius: "var(--radius-sm)",
                      background: "var(--danger-bg)",
                      border: "1px solid var(--danger)",
                      color: "var(--text)",
                    }}
                  >
                    ⚠️ {mimoModelsError}
                  </p>
                )}

                <div className="row" style={{ marginTop: 12 }}>
                  <button
                    className="btn secondary"
                    onClick={refreshMimoModels}
                    type="button"
                  >
                    Refresh models
                  </button>
                  <button
                    className="btn secondary"
                    onClick={testMimoConnection}
                    disabled={testing}
                  >
                    {testing ? "Testing\u2026" : "Test MiMo"}
                  </button>
                  {testResult?.provider === "mimo" && (
                    <span
                      className={testResult.ok ? "ok note" : "err note"}
                      style={{
                        maxWidth: 400,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {testResult.msg}
                    </span>
                  )}
                </div>
              </section>
            )}
          </section>

          {/* ── Chat Behavior (density + send) ────────────────────────────── */}
          <section
            id="settings-chat-behavior"
            ref={(el) => {
              if (el) sectionRefs.current.set("settings-chat-behavior", el);
            }}
            className="settings-section"
          >
            <hr
              style={{ margin: "28px 0 20px", borderColor: "var(--border)" }}
            />
            <h3 style={{ marginBottom: 16 }}>Chat Behavior</h3>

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

            {/* ── Send behavior toggle ──────────────────────────────────── */}
            <div className="settings-toggle-row">
              <div>
                <div className="settings-toggle-label">
                  Send with Shift+Enter
                </div>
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
          </section>

          {/* ── Telegram Integration ──────────────────────────────────────── */}
          <section
            id="settings-telegram"
            ref={(el) => {
              if (el) sectionRefs.current.set("settings-telegram", el);
            }}
            className="settings-section"
          >
            <hr
              style={{ margin: "28px 0 20px", borderColor: "var(--border)" }}
            />
            <h3 style={{ marginBottom: 16 }}>Telegram Bot</h3>

            <p
              className="note muted"
              style={{
                marginBottom: 16,
                padding: "10px 12px",
                background: "var(--danger-bg)",
                borderRadius: "var(--radius-sm)",
                border: "1px solid var(--danger)",
                color: "var(--text)",
              }}
            >
              ⚠️ Telegram messages pass through Telegram servers. ZeroArc data
              stays local on this PC, but anything you type in Telegram is
              handled by Telegram. Keep sensitive information in the web app.
            </p>

            <div className="settings-toggle-row">
              <div>
                <div className="settings-toggle-label">Enable Telegram bot</div>
                <div className="settings-toggle-desc">
                  Allow Telegram chat. Polling starts automatically when ZeroArc
                  starts.
                </div>
              </div>
              <label className="think-toggle" style={{ cursor: "pointer" }}>
                <span
                  className={`think-track${telegramEnabled ? " on" : ""}`}
                  onClick={() => setTelegramEnabled(!telegramEnabled)}
                >
                  <span className="think-knob" />
                </span>
              </label>
            </div>

            <label>Telegram bot token</label>
            <input
              className="input"
              type="password"
              placeholder={
                telegramTokenHint
                  ? `Saved: ${telegramTokenHint} (type to replace)`
                  : "Paste token from @BotFather"
              }
              value={telegramToken}
              onChange={(e) => setTelegramToken(e.target.value)}
            />
            <p className="note muted" style={{ marginTop: 6 }}>
              Create a bot with{" "}
              <a
                href="https://t.me/BotFather"
                target="_blank"
                style={{ color: "var(--accent)" }}
              >
                @BotFather
              </a>{" "}
              on Telegram. Token never leaves your PC.
            </p>

            <label>Authorized Telegram chat IDs</label>
            <input
              className="input"
              placeholder="123456789, 987654321"
              value={telegramAllowedIds}
              onChange={(e) => setTelegramAllowedIds(e.target.value)}
            />
            <p className="note muted" style={{ marginTop: 6 }}>
              Comma-separated Telegram user/chat IDs that can talk to the bot.
              Send any message to your bot to get your chat ID.
            </p>

            <div className="row" style={{ marginTop: 12 }}>
              <button
                className="btn secondary"
                onClick={testTelegram}
                disabled={testingTelegram}
              >
                {testingTelegram ? "Testing…" : "Test Telegram bot"}
              </button>
              {telegramTestResult && (
                <span
                  className={telegramTestResult.ok ? "ok note" : "err note"}
                >
                  {telegramTestResult.ok
                    ? `Connected as @${telegramTestResult.botUsername} ✓`
                    : telegramTestResult.error || "Test failed"}
                </span>
              )}
            </div>

            {telegramEnabled && (
              <>
                <div className="row" style={{ marginTop: 12 }}>
                  <button
                    className="btn secondary"
                    onClick={startTelegram}
                    disabled={telegramStatus === "running"}
                  >
                    Start polling
                  </button>
                  <button
                    className="btn secondary"
                    onClick={stopTelegram}
                    disabled={telegramStatus !== "running"}
                  >
                    Stop polling
                  </button>
                  <button
                    className="btn secondary"
                    onClick={refreshTelegramStatus}
                  >
                    Refresh
                  </button>
                </div>
                <p
                  className="note"
                  style={{
                    marginTop: 10,
                    color:
                      telegramStatus === "running"
                        ? "var(--accent)"
                        : telegramStatus === "error" ||
                            telegramStatus === "missing_token"
                          ? "var(--danger)"
                          : "var(--muted)",
                  }}
                >
                  Status:{" "}
                  {telegramStatus === "disabled" &&
                    "Disabled — enable above to use Telegram"}
                  {telegramStatus === "missing_token" &&
                    "Missing token — add your bot token above"}
                  {telegramStatus === "running" &&
                    "Running — bot is polling for messages"}
                  {telegramStatus === "error" &&
                    "Stopped — click Start to begin polling"}
                </p>
                <p
                  className="note muted"
                  style={{ marginTop: 6, fontSize: "0.85em" }}
                >
                  ⚡ When Telegram is enabled, polling starts automatically when
                  ZeroArc starts. Manual Stop stops the current poller but does
                  not disable auto-start. To prevent auto-start, toggle Telegram
                  off above.
                </p>
              </>
            )}
          </section>

          {/* ── Web Search ────────────────────────────────────────────────── */}
          <section
            id="settings-web-search"
            ref={(el) => {
              if (el) sectionRefs.current.set("settings-web-search", el);
            }}
            className="settings-section"
          >
            <hr
              style={{ margin: "28px 0 20px", borderColor: "var(--border)" }}
            />
            <h3 style={{ marginBottom: 16 }}>Web Search</h3>

            <div className="settings-toggle-row">
              <div>
                <div className="settings-toggle-label">Enable web search</div>
                <div className="settings-toggle-desc">
                  Let ZeroArc search DuckDuckGo when you ask about current or
                  web-based information. Free and runs locally.
                </div>
              </div>
              <label className="think-toggle" style={{ cursor: "pointer" }}>
                <span
                  className={`think-track${webSearchEnabled === "true" ? " on" : ""}`}
                  onClick={() =>
                    setWebSearchEnabled(
                      webSearchEnabled === "true" ? "false" : "true",
                    )
                  }
                >
                  <span className="think-knob" />
                </span>
              </label>
            </div>

            {webSearchEnabled === "true" && (
              <>
                <div className="settings-toggle-row" style={{ marginTop: 16 }}>
                  <div>
                    <div className="settings-toggle-label">
                      Auto-detect search intent
                    </div>
                    <div className="settings-toggle-desc">
                      Automatically search when your message looks like it needs
                      real-time info. Turn off to require the manual Web toggle.
                    </div>
                  </div>
                  <label className="think-toggle" style={{ cursor: "pointer" }}>
                    <span
                      className={`think-track${webSearchAuto === "true" ? " on" : ""}`}
                      onClick={() =>
                        setWebSearchAuto(
                          webSearchAuto === "true" ? "false" : "true",
                        )
                      }
                    >
                      <span className="think-knob" />
                    </span>
                  </label>
                </div>

                <p className="note muted" style={{ marginTop: 16 }}>
                  Uses an internal fallback pipeline: DuckDuckGo first, expanded
                  queries when results are empty, then Wikipedia for
                  encyclopedic queries. No search API key needed.
                </p>

                <label style={{ marginTop: 16 }}>Max search results</label>
                <input
                  className="input"
                  type="number"
                  min={1}
                  max={10}
                  value={webSearchMaxResults}
                  onChange={(e) => setWebSearchMaxResults(e.target.value)}
                  style={{ width: 80 }}
                />
                <p className="note muted" style={{ marginTop: 4 }}>
                  How many search results to return (1–10).
                </p>

                <label style={{ marginTop: 16 }}>Max pages to fetch</label>
                <input
                  className="input"
                  type="number"
                  min={0}
                  max={5}
                  value={webSearchMaxPages}
                  onChange={(e) => setWebSearchMaxPages(e.target.value)}
                  style={{ width: 80 }}
                />
                <p className="note muted" style={{ marginTop: 4 }}>
                  How many result pages to fetch full content from (0–5). More
                  pages = more context but slower.
                </p>

                <label style={{ marginTop: 16 }}>Timeout (seconds)</label>
                <input
                  className="input"
                  type="number"
                  min={3}
                  max={30}
                  value={webSearchTimeout}
                  onChange={(e) => setWebSearchTimeout(e.target.value)}
                  style={{ width: 80 }}
                />
                <p className="note muted" style={{ marginTop: 4 }}>
                  Maximum wait time for search and page fetch (3–30 seconds).
                  Default 10s.
                </p>
              </>
            )}
          </section>

          {/* ── Save + Test ───────────────────────────────────────────────── */}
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
              <span
                className={testResult.ok ? "ok note" : "err note"}
                style={{
                  maxWidth: 400,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {testResult.msg}
              </span>
            )}
          </div>
        </div>
        {/* end settings-content */}
      </div>
      {/* end settings-layout */}
    </div>
  );
}
