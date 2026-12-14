# Security Policy

## Supported Versions

Security updates are provided for the latest release on the `main` branch:

| Version | Supported |
| --- | --- |
| `0.6.x` (`main`) | Yes |

## Reporting a Vulnerability

Please **do not** report security vulnerabilities through public GitHub issues, discussions, or pull requests.

Instead, report them privately using [GitHub Security Advisories](https://github.com/NathanP278/openLyft/security/advisories/new).

When submitting a report, please include:

- A clear description of the vulnerability and its potential impact
- Step-by-step reproduction instructions or a minimal proof of concept
- Affected files, endpoints, or configuration (e.g., local PWA vs. Docker/Turso self-hosted sync)
- Any suggested mitigation or fix, if you have one

You can expect an initial acknowledgment within **72 hours**, followed by periodic status updates as we investigate and prepare a fix. Please allow reasonable time for a patch to be released before any public disclosure.

## Security Architecture & Safeguards

openLyft is designed around privacy and minimal attack surface:

- **Offline-First Local Storage**: By default, all workout logs, routines, and body metrics stay on your device in IndexedDB (`openLyftDB`). No account or cloud backend is required.
- **Optional Self-Hosted Sync & Access Control**: Server sync routes (`/api/db/sync`, `/api/suite/*`, `/api/auth/sync-session`) enforce strict Origin/Referer validation (`OPENLYFT_PUBLIC_ORIGIN`), optional `SYNC_ACCESS_KEY` passphrase sessions with HttpOnly cookies, and server-wide `LOCAL_ONLY` lockouts.
- **SSRF Protection**: The openSuite bridge validates target URLs against an SSRF guard (`src/lib/suite/url-guard.ts`) to block requests to private, loopback, or metadata IP ranges unless explicitly permitted via `OPENCALORY_ALLOW_PRIVATE_URL=1`.
- **Web Push Host Validation**: Push subscription endpoints are validated against known push service hosts (extensible via `PUSH_ALLOWED_HOSTS`).
- **Formula-Safe Exports**: CSV exports neutralize spreadsheet formula injection (`=`, `+`, `-`, `@`).
- **Client-Direct WebDAV**: WebDAV backups are uploaded directly from the browser without routing credentials through a third-party proxy.

## Self-Hosting Recommendations

If you self-host openLyft with cloud sync or Web Push enabled:

- Serve the application over **HTTPS** behind a reverse proxy (required for PWA service workers, Web Push, and secure cookies) and set `OPENLYFT_PUBLIC_ORIGIN` to your canonical origin.
- Set a strong `SYNC_ACCESS_KEY` whenever exposing a synced instance on the public internet.
- Store credentials and database tokens in `.env` and never commit `.env` files to version control.
- Keep Node.js, Docker base images, and npm dependencies up to date.
- Restrict filesystem permissions on any mounted `./data` SQLite volume.
