# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in ZeroArc, please **do not** open a public issue.

Instead, email the project maintainer directly:
- **Email:** fansurisa@gmail.com

Please include:
- A clear description of the vulnerability
- Steps to reproduce
- Affected versions (if known)
- Any suggested fixes (if you have them)

You will receive a response within 72 hours. Once the vulnerability is confirmed and fixed, a public advisory will be published.

---

## Important Security Notes for Users

### API Key Safety

**Never publish or commit your DeepSeek API key.**

- Your key lives in `.env.local`, which is gitignored.
- The key is stored server-side on your PC. Your browser and phone never see it.
- If you fork ZeroArc or contribute, double-check that your `.env.local` is not staged before committing.
- If you accidentally expose a key, **revoke it immediately** at [platform.deepseek.com](https://platform.deepseek.com) and generate a new one.

### Local Data

**Never commit the `data/` folder or any `.db` files.**

The `data/` folder contains:
- Your chat history
- Your memories and settings
- Your uploaded documents

These are gitignored by default — do not override this.

### Network Security

ZeroArc is designed for **local/home network use (LAN)**.

- By default, ZeroArc listens on `0.0.0.0:3000` so your phone can reach it over Wi-Fi.
- This means **any device on your home network** can open the ZeroArc interface.
- **Do not expose ZeroArc directly to the public internet** without proper security measures (reverse proxy with authentication, VPN, or Tailscale).
- If you plan to access ZeroArc from outside your home network, use a secure tunnel like **Tailscale** or a **VPN** — never port-forward directly.

### App PIN / Passcode

ZeroArc currently does not include a built-in authentication layer (PIN/passcode). If you expose ZeroArc beyond your local network:

1. **Add authentication** via a reverse proxy (e.g., nginx with basic auth, or Cloudflare Tunnel with access policies).
2. A built-in optional app PIN is on the roadmap.
3. Until then, keep ZeroArc on your local network only.

---

## Responsible Disclosure

We appreciate responsible disclosure. Please give us reasonable time to address any vulnerabilities before publishing details publicly.

---

*Last updated: 2026-06-08*
