# FashionTryon

Laptop simulator for a fashion retailer. Open the studio, select a garment, start the camera, center your shoulders and confirm the selection. Drag or resize the flat overlay. Select another garment to switch. End session clears the camera, overlay and saved list. The opening portrait and eight garment images are generated fixtures.

## Local setup

Use Node 24, Python 3.12 and two PowerShell terminals at the repository root.

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
# Optional in PowerShell 7, to enable retailer controls
$env:ADMIN_TOKEN = Read-Host -MaskInput "Choose a private retailer token"
.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000 --no-access-log
```

```powershell
cd frontend
npm ci
npm run build
npm start -- -H 127.0.0.1
```

Visit [studio](http://localhost:3000), [kiosk](http://localhost:3000/kiosk) or [retailer](http://localhost:3000/admin). Use the same token for the retailer. Reload the shopper page after changing inventory. For development use `npm run dev -- -H 127.0.0.1` in place of the build and start commands.

## Verification

Stop both services first. In backend run `.\.venv\Scripts\python.exe -m pytest -q` and `.\.venv\Scripts\ruff.exe check .`. In frontend run `npm run schema` after backend contract changes, then `npm run build`, `npx playwright install chromium` and `npm test`. Tests start isolated services on ports 3000 and 8000 with synthetic video and an in-memory catalog. See [API and failure injection](backend/README.md) and [reference investigation](docs/research.md).

## Capability register

| Capability | Mode and evidence | Limits |
| --- | --- | --- |
| Camera and switching | Browser MediaStream, Playwright synthetic stream and denial checks | Physical cameras and mobile Safari unvalidated |
| Visualization | Simulated wait and client-side movable sticker, browser workflow tests | No pose tracking, AI replacement, depth or fit prediction |
| Session authorization | FastAPI tenant checks, revocation and expiry tests in backend/test_studio.py | One process, public fixture assets, no production identity provider |
| Retailer | SQLite visibility, protected stats, browser visibility test | Default tenant UI, static operator token, no uploads or staff accounts |
| Kiosk | Shared portrait layout, 90-second idle cleanup, portrait browser check | No fleet enrollment or device monitoring. Idle timeout needs in-store validation |
| Performance | Browser Performance measures selection-next-frame, preview-after-grant and simulation-response | These exclude real inference and display scanout. No latency SLA established |
| Live and photo AI | Planned separate interfaces | Requires model terms review, hardware, privacy evaluation and quality benchmarks |

## Architecture and next benchmark

The browser owns camera frames. Next proxies metadata requests to loopback FastAPI. Fonts and images are local. There is no save-to-disk camera path. Use only in a trusted local development environment. Restrict origins, provision staff/device identities and audit telemetry, retention and egress before a customer deployment.

FastAPI owns catalog policy and time-limited grants. A server sweep handles lost clients. Keep one process until coordination and leases are shared. Move durable catalog records to tenant-scoped PostgreSQL and use centralized quotas and cancellation when adding workers. Keep photo submit/status/cancel independent of live open/update/close. A future live worker should pin a stream to one worker and discard obsolete frames under load.

Evaluate Rust first for measured frame conversion or media transport bottlenecks. Compare a native worker with the existing platform codec path on identical consented sequences. Record capture, copy, conversion, queue, inference, encoding and display timestamps, p50/p95, memory, dropped frames and concurrent streams. Include boundary copies. Adopt Rust only with a repeatable end-to-end gain. The current simulator sleeps deliberately and provides no evidence for that decision.
