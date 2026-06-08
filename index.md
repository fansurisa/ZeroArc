# ZeroArc — Project Index

> Auto-generated: 2026-06-03 · Updated: 2026-06-08
> A personal self-hosted AI hub (Next.js 14.2, React 18, node:sqlite)

---

## Architecture

```
Browser (React SPA)
  └─ Next.js App Router (Server Components + Client Components)
       ├─ API Routes (Route Handlers)
       ├─ node:sqlite (data/zeroarc.db)
       └─ DeepSeek API (chat + extraction)
```

---

## Route Map

| Route | File | Type |
|---|---|---|
| `/` | `src/app/page.tsx` | Server (dashboard) |
| `/chat/new` | `src/app/chat/new/page.tsx` | Server → Client |
| `/chat/[id]` | `src/app/chat/[id]/page.tsx` | Server → Client |
| `/daily-notes` | `src/app/daily-notes/page.tsx` | Server → Client |
| `/calendar` | `src/app/calendar/page.tsx` | Client |
| `/memory` | `src/app/memory/page.tsx` | Client |
| `/settings` | `src/app/settings/page.tsx` | Client |
| `/docs` | `src/app/docs/page.tsx` | Client |

## API Routes

| Route | File | Purpose |
|---|---|---|
| `POST /api/chat` | `src/app/api/chat/route.ts` | Send message, stream reply, auto-title, save meta |
| `GET/POST /api/conversations` | `src/app/api/conversations/route.ts` | List / create conversations |
| `GET/PATCH/DELETE /api/conversations/[id]` | `src/app/api/conversations/[id]/route.ts` | Single conversation CRUD |
| `GET/POST/PATCH/DELETE /api/memory` | `src/app/api/memory/route.ts` | Memory CRUD |
| `POST /api/memory/extract` | `src/app/api/memory/extract/route.ts` | AI memory extraction |
| `GET/POST /api/settings` | `src/app/api/settings/route.ts` | Settings CRUD |
| `POST /api/settings/test` | `src/app/api/settings/test/route.ts` | Test DeepSeek connection |
| `GET/POST/DELETE /api/documents` | `src/app/api/documents/route.ts` | Document CRUD (RAG) |
| `GET/DELETE /api/documents/[id]` | `src/app/api/documents/[id]/route.ts` | Single document |
| `GET /api/documents/[id]/file` | `src/app/api/documents/[id]/file/route.ts` | Serve file |
| `POST /api/documents/[id]/open` | `src/app/api/documents/[id]/open/route.ts` | RAG-based question |

---

## Component Tree

```
RootLayout (src/app/layout.tsx)
  ├─ SplashScreen
  ├─ SidebarProvider
  │   ├─ Sidebar
  │   │   ├─ ThemeToggle
  │   │   └─ ContextMenu (right-click)
  │   └─ main.main-content
  │       └─ {page}
  ├─ GlobalSearch (Alt+J)
  └─ GlobalShortcuts (Ctrl+., Esc)

Dashboard (src/app/page.tsx)
  ├─ LiveDateTime
  ├─ NewChatButton
  └─ DailyNotesPreviewCard
      └─ WeekSelector → DayButton[]

Chat (src/app/chat/[id]/page.tsx → ChatClient)
  ├─ Chat messages (ReactMarkdown + remarkGfm)
  ├─ Copy button (per assistant msg)
  ├─ Model selector + Think toggle (inside composer)
  └─ Composer (unified card)

Daily Notes (src/app/daily-notes/page.tsx → DailyNotesClient)
  ├─ Focus Mode toggle (Ctrl+.)
  ├─ LiveDateTime (compact)
  ├─ WeekSelector → DayButton[]
  ├─ Go to Today button
  └─ NotesWorkspace
      └─ NoteColumn[] (3 / 1 in focus mode)

Calendar (src/app/calendar/page.tsx → CalendarClient)
  ├─ DayEventsModal
  └─ EventModal (add/edit/delete events)

Memory (src/app/memory/page.tsx)
  └─ Inline edit + delete per memory item

Settings (src/app/settings/page.tsx)
  ├─ API key
  ├─ Display name
  ├─ Default model
  ├─ System prompt
  └─ Send with Shift+Enter toggle
```

---

## Lib Modules

| File | Exports | Purpose |
|---|---|---|
| `src/lib/db.ts` | `db`, `getSetting`, `setSetting` | node:sqlite singleton, settings helpers |
| `src/lib/deepseek.ts` | `deepseekChat`, `deepseekComplete`, ... | DeepSeek API client |
| `src/lib/memory.ts` | `getMemories`, `addMemory`, `deleteMemory`, `updateMemory`, `moveMemoryKind`, `extendExpiry`, `markDone`, `markActive`, `setExpiry`, `classifyMemory`, `suggestExpiry`, `buildSystemPrompt`, `extractMemories`, `migrateExistingMemories` | Memory with lifecycle (Temporary/Fundamental) + AI extraction |
| `src/lib/calendar.ts` | `CalendarEvent`, `addEvent`, `updateEvent`, `deleteEvent`, `getEventsForDate`, `getUpcomingEvents`, `parseReminderFromMessage`, `relativeLabel`, `formatTime` | Calendar CRUD + reminder parsing |
| `src/lib/daily-notes.ts` | `loadNote`, `saveNote` | localStorage daily note operations |
| `src/lib/dates.ts` | `formatDate`, `formatDisplay`, `addDays`, `startOfWeek`, `isToday`, `isSameDay`, `getDateKey`, `today`, `buildWeek` | Zero-alloc date utilities |
| `src/lib/rag.ts` | BM25 document search | Local RAG (no embeddings API) |
| `src/lib/extract.ts` | PDF + text extraction | Document parsing |
| `src/lib/useEvents.ts` | `useEvents` hook | Calendar events hook |

---

## Shared Components

| Component | File | Purpose |
|---|---|---|
| `Sidebar` | `src/components/Sidebar.tsx` | Navigation sidebar with chat history, right-click context menu |
| `SidebarContext` | `src/components/SidebarContext.tsx` | Collapsed state + toggle |
| `SidebarProvider` | Same file | Context provider |
| `ChatClient` | `src/components/ChatClient.tsx` | Full chat UI (messages, composer, model/think, copy) |
| `NewChatButton` | `src/components/NewChatButton.tsx` | Navigate to /chat/new |
| `ThemeToggle` | `src/components/ThemeToggle.tsx` | Light/dark toggle in sidebar nav |
| `LiveDateTime` | `src/components/LiveDateTime.tsx` | Real-time clock with second ring animation |
| `GlobalSearch` | `src/components/GlobalSearch.tsx` | Alt+J command palette |
| `GlobalShortcuts` | `src/components/GlobalShortcuts.tsx` | Ctrl+. (Focus Mode), Esc (exit) |
| `ContextMenu` | `src/components/ContextMenu.tsx` | Reusable right-click menu |
| `SplashScreen` | `src/components/SplashScreen.tsx` | App loading screen |
| `Skeleton` | `src/components/Skeleton.tsx` | Spinner + Skeleton loading placeholders |

---

## Daily Notes Components

| Component | File | Purpose |
|---|---|---|
| `DailyNotesPreviewCard` | `src/components/daily-notes/DailyNotesPreviewCard.tsx` | Homepage card with week selector |
| `DailyNotesClient` | `src/app/daily-notes/DailyNotesClient.tsx` | Full page state: selectedDate, focusMode, zenMode |
| `WeekSelector` | `src/components/daily-notes/WeekSelector.tsx` | 7-day row with chevrons |
| `DayButton` | `src/components/daily-notes/DayButton.tsx` | Single day pill |
| `NotesWorkspace` | `src/components/daily-notes/NotesWorkspace.tsx` | 3-column or single-column note grid |
| `NoteColumn` | `src/components/daily-notes/NoteColumn.tsx` | Date header + localStorage-backed textarea |

---

## Calendar Components

| Component | File | Purpose |
|---|---|---|
| `CalendarClient` | `src/components/calendar/CalendarClient.tsx` | Calendar page with agenda view |
| `EventModal` | `src/components/calendar/EventModal.tsx` | Add/edit/view event modal |
| `DayEventsModal` | `src/components/calendar/DayEventsModal.tsx` | Day's events list modal |
| `EventPill` | `src/components/calendar/EventPill.tsx` | Small event badge in note columns |
| `AnnouncementBar` | `src/components/calendar/AnnouncementBar.tsx` | Upcoming event banner |

---

## localStorage Keys

| Key | Format | Purpose |
|---|---|---|
| `theme` | `"light"` / `"dark"` | Theme preference |
| `zeroarc.thinking` | `"true"` / `"false"` | Thinking mode toggle |
| `zeroarc_send_shift_enter` | `"true"` / `"false"` | Send behavior setting |
| `daily-note-YYYY-MM-DD` | `string` | Daily note content per date |
| `zeroarc.calendarEvents` | `JSON CalendarEvent[]` | Calendar events |
| `zeroarc.cachedChats` | `JSON Conv[]` | Sidebar chat cache for GlobalSearch |
| `zeroarc.recentInteractions` | `JSON RecentInteraction[]` | Recently opened items for GlobalSearch |

---

## Database Tables (SQLite)

| Table | Columns | Purpose |
|---|---|---|
| `settings` | `key TEXT PK, value TEXT` | App settings |
| `conversations` | `id, title, created_at, updated_at` | Chat sessions |
| `messages` | `id, conversation_id, role, content, meta, created_at` | Chat messages (meta = JSON metadata) |
| `memories` | `id, content UNIQUE, kind, expires_at, status, completed_at, created_at` | Long-term memory facts (Temporary with expiry / Fundamental durable) |
| `documents` | `id, filename, stored_path, ext, size, pages, created_at` | Uploaded documents |
| `chunks` | `id, document_id, page, ord, content` | Document text chunks for RAG |

---


## Memory System

ZeroArc's memory has two types with different lifecycles:

| Type | Purpose | Expiry | Examples |
|---|---|---|---|
| **Temporary** | Short-lived tasks, reminders, events, deadlines | Has expiry date; auto-archives when expired | "FGD scheduled tomorrow", "Submit report by Monday" |
| **Fundamental** | Durable user identity, preferences, projects | None — persists indefinitely | User name, preferred workflow, design preferences |

### Lifecycle rules
- Memories can be moved between Temporary and Fundamental at any time.
- Temporary memories **must** have an expiry date. When moving Fundamental → Temporary without one, an expiry picker appears.
- Expired temporary memories move to the **Archived / Expired** view automatically.
- Completed items are marked as "Done" and hidden from the active list.
- The **"Review memories"** button auto-classifies all existing unclassified memories using pattern detection.
- Every action (move, edit, delete, extend) shows a **toast feedback** so the user knows the change succeeded.
- Expiry dates are displayed as relative labels: "Expires tomorrow", "Expires in 7 days", "Expired 2d ago".
- Never keep time-sensitive tasks as Fundamental — they should be Temporary with expiry.

### AI memory extraction
When memories are extracted from chat, the AI classifies each fact as temporary or fundamental. The chat UI shows a subtle feedback bar with the type badge and expiry date.

---


> **Design tokens, component patterns, and accessibility rules** → see [design.md](design.md)

---

## Documentation

| File | Purpose |
|---|---|
| `README.md` | Project overview, features, installation, roadmap |
| `LICENSE` | MIT license |
| `CONTRIBUTING.md` | Setup, coding conventions, PR checklist |
| `SECURITY.md` | Vulnerability reporting, security guidance |
| `CHANGELOG.md` | Version history (Keep a Changelog format) |
| `AGENTS.md` | Rules for AI coding agents working on ZeroArc |
| `PRD.md` | Product requirements and architecture overview |
| `RUN.md` | Quick-start guide for running the app |
| `TASKS.md` | Phase 1 build checklist |
| `docs/monetization.md` | Monetization strategy (free core + paid convenience) |
| `.github/FUNDING.yml` | GitHub Sponsors and donation links |
| `.github/ISSUE_TEMPLATE/bug_report.md` | Bug report template |
| `.github/ISSUE_TEMPLATE/feature_request.md` | Feature request template |
| `.github/pull_request_template.md` | PR checklist and template |

---

## Keyboard Shortcuts

| Shortcut | Scope | Action |
|---|---|---|
| `Alt+J` | Global | Open/close Global Search |
| `Ctrl+.` | Global | Toggle Focus Mode |
| `Esc` | Global | Close modal / exit Focus Mode |
| `Alt+0-5,R` | GlobalSearch | Switch search scope |
| `↑↓` | GlobalSearch | Navigate results |
| `Enter` | GlobalSearch | Select result |
| `Enter` | Chat composer | Send message |
| `Shift+Enter` | Chat composer | New line (or send, if toggle ON) |
