const fs = require('fs');
let f = fs.readFileSync('src/components/ChatClient.tsx', 'utf8');

// Fix className={}
f = f.replace("className={}", "className={`think-track${thinking ? ' on' : ''}`}");

// Move button inside composer-input-row
f = f.replace(
  "            onKeyDown={onKeyDown}\n          />\n        </div>\n        <button className=\"btn\" onClick={send}",
  "            onKeyDown={onKeyDown}\n          />\n          <button className=\"btn\" onClick={send}"
);
f = f.replace(
  "          {busy ? \"…\" : \"Send\"}\n        </button>\n      </div>\n    </div>",
  "            {busy ? \"…\" : \"Send\"}\n          </button>\n        </div>\n      </div>\n    </div>"
);

fs.writeFileSync('src/components/ChatClient.tsx', f);
console.log('done');
