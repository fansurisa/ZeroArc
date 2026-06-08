const fs=require('fs');
let f=fs.readFileSync('src/components/ChatClient.tsx','utf8');

// Remove model + think from header
f=f.replace(
  /        <\/strong>\n        <select[\s\S]*?<\/select>\n        <label className="think-toggle"[\s\S]*?<\/label>\n        \{convId/,
  '        </strong>\n        {convId'
);

// Add composer toolbar
f=f.replace(
  '      <div className="composer">\n        <div className="grow">\n          <textarea',
  '      <div className="composer">\n        <div className="composer-toolbar">\n          <select value={model} onChange={(e) => setModel(e.target.value)} style={{ fontSize: 12, padding: "4px 8px", borderRadius: 6 }}>\n            <option value="deepseek-chat">DeepSeek V3</option>\n            <option value="deepseek-reasoner">DeepSeek R1</option>\n          </select>\n          <label className="think-toggle" title="Thinking mode">\n            <span className="think-label">Think</span>\n            <span className={`think-track${thinking ? " on" : ""}`} onClick={toggleThinking}>\n              <span className="think-knob" />\n            </span>\n          </label>\n        </div>\n        <div className="composer-input-row">\n          <textarea'
);

// Fix closing
f=f.replace(
  '        <button className="btn" onClick={send} disabled={busy || !input.trim()}>\n          {busy ? "…" : "Send"}\n        </button>\n      </div>',
  '          <button className="btn" onClick={send} disabled={busy || !input.trim()}>\n            {busy ? "…" : "Send"}\n          </button>\n        </div>\n      </div>'
);

f=f.replace('      </div>\n    </div>\n  );\n}','    </div>\n  );\n}');

fs.writeFileSync('src/components/ChatClient.tsx',f);
console.log('done');
