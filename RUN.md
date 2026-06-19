# Running ZeroArc

## Start it
**Easiest:** double-click **`START-ZeroArc.bat`**. A terminal window opens,
the server starts, and your browser opens automatically to
`http://localhost:3000` once the server is ready (usually ~10–20 seconds on
first launch). Keep the terminal window open while using ZeroArc; close it
to stop.

**Or** in a terminal:
```
npm run dev
```
(No auto-open browser when started this way.)

### Disable auto-open browser
If you prefer to open the browser yourself, edit `START-ZeroArc.bat` and
change the line at the top:
```batch
set AUTO_OPEN_BROWSER=0
```

## Open it
- **On this PC:** http://localhost:3000
- **On your phone / tablet (same Wi-Fi):** `http://<your-pc-ip>:3000`
  - The .bat window prints your current PC IP each time it starts.

## First-time setup (once)
1. Open **Settings** (gear icon, top-right).
2. Paste your **DeepSeek API key** (get one at https://platform.deepseek.com).
3. Optionally set your **name** and a **personality**.
4. Click **Test connection** → should say "Connected to DeepSeek ✓".
5. Go Home → **New Chat** → start talking.

## Phone can't open it?
- Make sure the phone is on the **same Wi-Fi** as the PC.
- First run: Windows may pop up a **Firewall** prompt — click **Allow** (Private networks).
- If no prompt and it still won't load, allow Node through the firewall (run **PowerShell as Administrator**):
  ```powershell
  New-NetFirewallRule -DisplayName "ZeroArc" -Direction Inbound -LocalPort 3000 -Protocol TCP -Action Allow -Profile Private
  ```

## Start ZeroArc automatically with Windows

### Turn on auto-start
Double-click **`scripts\install-startup.bat`**. This adds a shortcut to your
Windows Startup folder so ZeroArc launches every time you sign in.

### Turn off auto-start
Double-click **`scripts\uninstall-startup.bat`**. This removes the shortcut.
ZeroArc will no longer start automatically.

> **Note:** When auto-start is enabled, Windows opens a terminal window for
> ZeroArc each time you sign in. The browser will also open automatically.
> Close the terminal window to stop ZeroArc.

## Telegram bot (optional)

ZeroArc can expose a Telegram bot so you can chat with it from your phone or
any device with Telegram, even when ZeroArc is only running on your PC.

> ⚠️ **Privacy:** Telegram messages pass through Telegram servers. Your
> ZeroArc data (memories, chats, documents, settings) stays on this PC.
> Anything you type into Telegram is handled by Telegram. Keep sensitive
> information in the web app.

### Auto-start behavior

Telegram polling **starts automatically** whenever ZeroArc starts, as long as:
- The Telegram integration is **enabled** in Settings, and
- A **bot token** is configured.

You do **not** need to manually press "Start Telegram bot" or launch a
separate process. When you close the ZeroArc terminal, the Telegram bot
stops automatically because ZeroArc stops.

If ZeroArc is set to auto-start with Windows (see above), Telegram polling
will also start automatically with Windows.

To disable auto-start, toggle Telegram **off** in Settings.

### Setup

1. Create a bot with [@BotFather](https://t.me/BotFather) on Telegram:
   - Send `/newbot` and follow the prompts.
   - BotFather gives you a **bot token** (e.g. `123456:ABC-DEF...`).
2. Open **Settings** → Telegram Bot section:
   - Enable the toggle.
   - Paste your bot token.
   - Add your Telegram chat ID to the allowlist.
3. To get your chat ID: send any message to your bot. If you're not
   authorized yet, the bot replies with your chat ID. Add it in Settings.
4. ZeroArc must be running for the bot to work.

### Telegram bot commands

Telegram conversations are **read-only** in the ZeroArc web UI.
All chat interaction happens from the Telegram app on your phone.
The web view (`/telegram`) shows your conversation history and offers
a **Reset** button to start a fresh session without changing bot settings.

| Command | Action |
|---|---|
| `/start` | Show bot status and your chat ID |
| `/help` | Show available commands |
| `/new` | Start a new conversation |
| `/status` | Show ZeroArc and DeepSeek status |
| `/memory` | Show active memories |
| `/docs` | List uploaded documents |
| `/doc <id>` | Ask about a specific document |
| `/docs_all` | Ask across all documents |
| `/chat` | Switch back to normal chat mode |

## How memory works
ZeroArc maintains two kinds of memory:
- **Temporary** — short-lived facts, tasks, reminders, deadlines. Each has an expiry date
  and auto-archives when expired. Examples: "submit report on Monday", "FGD tomorrow".
- **Fundamental** — durable knowledge about you (preferences, name, projects, workflow).
  These persist indefinitely and feed into every future chat.

Memories can be moved between types at any time. Temporary items require an expiry date.
See/edit/manage them on the **Memory** page. AI-extracted memories show a subtle type badge
in chat. Nothing leaves your PC except the prompts sent to DeepSeek (or nothing at all if
using Ollama local mode).

### Memory cleanup and deduplication
ZeroArc automatically skips low-value memories (assistant capability questions, conversation
meta, date/time checks) and detects near-duplicates during extraction. Duplicates are silently
skipped or merged into existing memories.

To manually clean up existing duplicates:
1. Open the **Memory** page.
2. Click **"Clean up duplicates"** — ZeroArc scans active memories and groups similar ones.
3. For each group, choose:
   - **Merge** — keep the first item, archive the rest (they'll be marked as expired).
   - **Archive all** — archive all items in the group.
4. Or click **"Merge all"** to handle all groups at once.
5. Click **"Dismiss"** to close without changes.

Archived memories can be viewed by toggling the **Archived / Expired** tab on the Memory page.
You can reactivate any archived memory from there.

## Web search (free, best-effort)

ZeroArc can search the internet and use current web results in chat without
paid APIs or subscriptions.

### How it works
- **DuckDuckGo** is the default free search provider (via the public HTML endpoint).
- **Wikipedia** serves as a stable fallback when a query looks encyclopedic.
- **Direct URL fetch** extracts readable text when you paste a link.

### Limitations
- This is **free-tier, best-effort** — not an official Google/Bing paid API.
- DuckDuckGo may occasionally block requests or change its HTML structure.
- When DuckDuckGo fails, Wikipedia steps in for encyclopedic queries.
- There is **no SLA** — search quality and availability are not guaranteed.

### Privacy
- Search queries and page URLs are sent to public websites (DuckDuckGo,
  Wikipedia) and to the pages you fetch — exactly like a normal browser.
- Your local ZeroArc data (memories, chats, documents, settings) stays on
  your PC. Only your search queries leave your network.
- If using DeepSeek or MiMo as your AI provider, the web context extracted from
  pages is included in your LLM prompt and sent to the provider's servers.

### Configuration
Web search settings are in the Settings page under "Web Search":
- **Enable/disable** web search globally (default: enabled).
- **Auto-detect search intent** — when enabled, ZeroArc automatically searches
  when your message looks like it needs real-time info (default: on). Turn off
  to require the manual Web toggle in the chat composer.
- **Max results** (default 5) and **max pages to fetch** (default 3).

### Enabling / disabling
1. Open **Settings** → scroll to "Web Search".
2. Toggle **Enable web search** on or off.
3. When disabled, the assistant tells you web search is unavailable and
   suggests you enable it in Settings.
4. Click **Save settings** to persist.

### Manual Web toggle
In the chat composer, next to the "Think" toggle, there's a **Web** toggle.
When enabled, web search is forced for the next message regardless of auto-detect
results. It resets after each message.

### Search may fail
DuckDuckGo is free and may occasionally block requests if the rate is too high.
When DuckDuckGo fails, Wikipedia steps in for encyclopedic queries. If both
fail, the assistant tells you clearly and suggests trying again or pasting a
direct link.

---

## Your data
Everything lives in the **`data/`** folder (a single SQLite file). Back it up by copying that folder.
Delete it to wipe all chats, memories, and settings.

## Using local LLM with Ollama

ZeroArc can use a local model instead of the DeepSeek cloud API. This keeps your
conversations completely private — nothing leaves your PC, not even the prompt.

### Install Ollama
1. Download and install [Ollama](https://ollama.com) for Windows.
2. Ollama runs as a background service on port 11434.

### Pull a model
Open a terminal and pull a model:
```
ollama pull gemma3:4b
```

**Recommended Gemma variants:**

| Model | Size | RAM needed | Notes |
|---|---|---|---|
| `gemma3:4b` | ~3 GB | 8 GB | Fast, good for simple chat and tasks |
| `gemma3:12b` | ~8 GB | 16 GB | Stronger reasoning, needs more RAM/VRAM |
| `gemma3:27b` | ~16 GB | 32 GB | Best local quality, needs a powerful GPU |

You can pull any model available in the [Ollama library](https://ollama.com/library).

### Switch to local mode
1. Go to **Settings** > AI Provider section.
2. Change "Default provider" to **Ollama Local**.
3. Click **Refresh local models** to see installed models.
4. Select a model from the dropdown.
5. Click **Test Ollama** to verify the connection.
6. Click **Save settings**.

### Important notes
- **Local mode is private** — nothing goes to the cloud.
- **Local mode is slower** on most consumer hardware. Expect longer response times.
- **Bigger models = more RAM/VRAM**. If your PC has 8 GB RAM, stay with `gemma3:4b`.
- **DeepSeek is still available**. Switch back to "DeepSeek (cloud)" anytime in Settings.
- Ollama must be **running** while using local mode. Start it from the Start Menu
  or run `ollama serve` in a terminal.

## Using Xiaomi MiMo Direct API

ZeroArc can use the MiMo cloud API as an alternative
cloud provider. MiMo models like mimo-v2.5-pro run on their servers — your prompts
are sent to the MiMo API endpoint, similar to how DeepSeek works.

### Setup
1. Get an API key from the Xiaomi MiMo API platform (or another OpenAI-compatible host that serves MiMo, such as [SiliconFlow](https://cloud.siliconflow.cn)).
2. In ZeroArc Settings > AI Provider, select **Xiaomi MiMo (cloud API)**.
3. Paste your API key into the "MiMo API key" field.
4. (Optional) Adjust the **MiMo base URL** — default is `https://api.xiaomimimo.com/v1`.
5. Choose a model — mimo-v2.5-pro (reasoning), mimo-v2-omni (multimodal/vision), or mimo-v2-flash (fast). Some OpenAI-compatible hosts list these with a XiaomiMiMo/ prefix (e.g. XiaomiMiMo/MiMo-V2.5-Pro); ZeroArc strips the prefix automatically.
6. Click **Test MiMo** to verify the connection.
7. Click **Save settings**.

### Important notes
- **MiMo is a cloud API** — your prompts are sent to the provider's servers.
- **Your API key stays on your PC** and is never exposed to the browser in full.
- **Model names may change** over time. Use the Refresh button or enter names manually.
- **MiMo is optional** — DeepSeek and Ollama keep working when MiMo is not selected.
