const fs = require('fs');
let f = fs.readFileSync('src/components/ChatClient.tsx', 'utf8');

// 1. Remove model + think from header
f = f.replace(
  /        <\/strong>\n        <select[\s\S]*?<\/select>\n        <label className="think-toggle"[\s\S]*?<\/label>\n        \{convId/,
  '        </strong>\n        {convId'
);

// 2. Replace composer with model + think + send
f = f.replace(
  '      <div className="composer">\n        <div className="grow">\n          <textarea',
  '      <div className="chat-composer-shell">\n        <div className="chat-composer">\n          <textarea\n            className="chat-input"'
);

// Fix textarea closing and add footer
f = f.replace(
  '            onKeyDown={onKeyDown}\n          />\n        </div>\n        <button className="btn" onClick={send}',
  '            onKeyDown={onKeyDown}\n          />\n          <div className="composer-footer">\n            <div className="composer-left">\n              <select value={model} onChange={(e) => setModel(e.target.value)} style={{ fontSize: 12, padding: "0 8px", height: 30, borderRadius: 8, border: "1px solid var(--border)", background: "var(--panel-2)", color: "var(--text)" }}>\n                <option value="deepseek-chat">DeepSeek V3</option>\n                <option value="deepseek-reasoner">DeepSeek R1</option>\n              </select>\n              <label className="think-toggle" title="Thinking" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer", color: "var(--muted)", height: 30 }}>\n                Think\n                <span className={`think-track${thinking ? " on" : ""}`} onClick={toggleThinking}>\n                  <span className="think-knob" />\n                </span>\n              </label>\n            </div>\n            <button className="send-btn" onClick={send}'
);

// Fix closing
f = f.replace(
  '        <button className="btn" onClick={send} disabled={busy || !input.trim()}>\n          {busy ? "…" : "Send"}\n        </button>\n      </div>',
  '            disabled={busy || !input.trim()}>\n              {busy ? "…" : "Send"}\n            </button>\n          </div>\n        </div>\n      </div>'
);

fs.writeFileSync('src/components/ChatClient.tsx', f);
console.log('done');
