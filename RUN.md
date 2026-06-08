# Running ZeroArc

## Start it
**Easiest:** double-click **`START-ZeroArc.bat`**. A window opens and shows your links. Keep it open while using ZeroArc; close it to stop.

**Or** in a terminal:
```
npm run dev
```

## Open it
- **On this PC:** http://localhost:3000
- **On your phone / tablet (same Wi-Fi):** `http://<your-pc-ip>:3000`
  - Current PC IP: **http://10.135.243.22:3000** (this can change — the .bat window prints the current one each time)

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

## How memory works
ZeroArc maintains two kinds of memory:
- **Temporary** — short-lived facts, tasks, reminders, deadlines. Each has an expiry date
  and auto-archives when expired. Examples: "submit report on Monday", "FGD tomorrow".
- **Fundamental** — durable knowledge about you (preferences, name, projects, workflow).
  These persist indefinitely and feed into every future chat.

Memories can be moved between types at any time. Temporary items require an expiry date.
See/edit/manage them on the **Memory** page. AI-extracted memories show a subtle type badge
in chat. Nothing leaves your PC except the prompts sent to DeepSeek.

## Your data
Everything lives in the **`data/`** folder (a single SQLite file). Back it up by copying that folder.
Delete it to wipe all chats, memories, and settings.
