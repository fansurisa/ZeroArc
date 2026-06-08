const fs = require('fs');
let f = fs.readFileSync('src/components/ChatClient.tsx', 'utf8');

// Add latestIdx calculation before return
f = f.replace(
  '  return (\n    <div className="chat-wrap">',
  '  const lastAssistantIdx = [...messages].reverse().findIndex(m => m.role === "assistant" && m.content);\n  const latestIdx = lastAssistantIdx >= 0 ? messages.length - 1 - lastAssistantIdx : -1;\n\n  return (\n    <div className="chat-wrap">'
);

// Add latest-assistant class to bubble
f = f.replace(
  'className={`bubble',
  'className={`bubble${i === latestIdx ? " latest-assistant" : ""}'
);

fs.writeFileSync('src/components/ChatClient.tsx', f);
console.log('done');
