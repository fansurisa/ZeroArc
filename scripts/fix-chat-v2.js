const fs = require('fs');
let f = fs.readFileSync('src/components/ChatClient.tsx', 'utf8');

// 1. Add density + fontSize + displayOpen state after model state
f = f.replace(
  'const [model, setModel] = useState(defaultModel);',
  `const [model, setModel] = useState(defaultModel);
  const [chatDensity, setChatDensity] = useState(() => { if (typeof window !== "undefined") { const v = parseInt(localStorage.getItem("zeroarc.chatDensity") || "1"); return v >= 0 && v <= 2 ? v : 1; } return 1; });
  const [chatFontSize, setChatFontSize] = useState(() => { if (typeof window !== "undefined") { const v = parseInt(localStorage.getItem("zeroarc.chatFontSize") || "15"); return v >= 13 && v <= 18 ? v : 15; } return 15; });
  const [displayOpen, setDisplayOpen] = useState(false);`
);

// 2. Add chatStyle before return
f = f.replace(
  '  return (',
  '  const chatStyle = { fontSize: chatFontSize + "px" } as React.CSSProperties;\n\n  return ('
);

// 3. Add data-density + style to chat-wrap
f = f.replace(
  '<div className="chat-wrap">',
  '<div className="chat-wrap" data-density={chatDensity} style={chatStyle}>'
);

// 4. Add Aa button + popover before chat-scroll
f = f.replace(
  '<div className="chat-scroll"',
  `<div className="chat-display-btn-wrap">
        <button className="btn icon chat-aa-btn" onClick={() => setDisplayOpen(v => !v)} title="Display" style={{ width: 32, height: 32, fontSize: 12 }}>Aa</button>
        {displayOpen && (
          <div className="chat-display-popover">
            <div className="cdp-row"><span>Density</span><input type="range" min={0} max={2} value={chatDensity} onChange={e => { const v = parseInt(e.target.value); setChatDensity(v); localStorage.setItem("zeroarc.chatDensity", String(v)); }} /></div>
            <div className="cdp-row"><span>Font Size</span><input type="range" min={13} max={18} value={chatFontSize} onChange={e => { const v = parseInt(e.target.value); setChatFontSize(v); localStorage.setItem("zeroarc.chatFontSize", String(v)); }} /><span className="cdp-val">{chatFontSize}px</span></div>
            <div className="cdp-labels"><span>Comfortable</span><span>Compact</span><span>Dense</span></div>
            <button className="btn secondary" style={{ fontSize: 11, padding: "3px 10px", marginTop: 6 }} onClick={() => { setChatDensity(1); setChatFontSize(15); localStorage.setItem("zeroarc.chatDensity","1"); localStorage.setItem("zeroarc.chatFontSize","15"); }}>Reset</button>
          </div>
        )}
      </div>
      <div className="chat-scroll"`
);

fs.writeFileSync('src/components/ChatClient.tsx', f);
console.log('done');
