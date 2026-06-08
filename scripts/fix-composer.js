const fs = require('fs');
let f = fs.readFileSync('src/components/ChatClient.tsx', 'utf8');

// Find and replace the entire composer section
const oldComposer = `      <div className="composer">`;
const newComposer = `      <div className="chat-composer-shell">
        <div className="chat-composer">
          <textarea
            ref={taRef}
            className="chat-input"
            rows={1}
            placeholder="Message ZeroArc…"
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              autoGrow();
            }}
            onKeyDown={onKeyDown}
          />
          <div className="composer-footer">
            <div className="composer-left">
              <select value={model} onChange={(e) => setModel(e.target.value)} style={{ fontSize: 12, padding: '4px 8px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--panel-2)', color: 'var(--text)' }}>
                <option value="deepseek-chat">DeepSeek V3</option>
                <option value="deepseek-reasoner">DeepSeek R1</option>
              </select>
              <label className="think-toggle" title="Thinking" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer', color: 'var(--muted)' }}>
                Think
                <span className={thinkTrackClass} onClick={toggleThinking}>
                  <span className="think-knob" />
                </span>
              </label>
            </div>
            <button className="send-btn" onClick={send} disabled={busy || !input.trim()}>
              {busy ? '…' : 'Send'}
            </button>
          </div>
        </div>
      </div>`;

// Find end of composer section
let startIdx = f.indexOf('      <div className="composer">');
let endIdx = f.indexOf('    </div>\n  );\n}', startIdx);

if (startIdx > 0 && endIdx > 0) {
  f = f.substring(0, startIdx) + newComposer + '\n    </div>\n  );\n}';
}

fs.writeFileSync('src/components/ChatClient.tsx', f);
console.log('start:', startIdx, 'end:', endIdx);
