# FashionTryon

Laptop simulator for a fashion retailer. Open the studio, select a garment, start the camera, center your shoulders and confirm the selection. Drag or resize the flat overlay. Select another garment to switch. End session clears the camera, overlay and saved list. The opening portrait and eight initial garment images are generated fixtures. [Shop](http://localhost:3000/shop) uses Three.js for an interactive front-photo relief. Its curved surface approximates depth. WebGL fallback shows the original photo.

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

Stop both services first. In backend run `.\.venv\Scripts\python.exe -m pytest -q` and `.\.venv\Scripts\ruff.exe check .`. In frontend run `npm run schema` after backend contract changes, then `npm run build`, `npx playwright install chromium` and `npm test`. Tests start isolated services on ports 3100 and 8000 with synthetic video and an in-memory catalog. See [API and failure injection](backend/README.md) and [reference investigation](docs/research.md).

## Capability register

| Capability | Mode and evidence | Limits |
| --- | --- | --- |
| Camera and switching | Browser MediaStream, Playwright synthetic stream and denial checks | Physical cameras and mobile Safari unvalidated |
| Visualization | Simulated wait and client-side movable sticker, browser workflow tests | No pose tracking, AI replacement, depth or fit prediction |
| Session authorization | FastAPI tenant checks, revocation and expiry tests in backend/test_studio.py | One process, public fixture assets, no production identity provider |
| Retailer | SQLite catalog, protected stats, browser lifecycle tests | Product upload, edit and deletion tested. Default tenant UI, local operator token, no staff accounts |
| Kiosk | Shared portrait layout, 90-second idle cleanup, portrait browser check | No fleet enrollment or device monitoring. Idle timeout needs in-store validation |
| Performance | Browser Performance measures selection-next-frame, preview-after-grant and simulation-response | These exclude real inference and display scanout. No latency SLA established |
| Live and photo AI | Planned separate interfaces | Requires model terms review, hardware, privacy evaluation and quality benchmarks |

## Architecture and next benchmark

The browser owns camera frames. Next proxies metadata requests to loopback FastAPI. Fonts and images are local. There is no save-to-disk camera path. Use only in a trusted local development environment. Restrict origins, provision staff/device identities and audit telemetry, retention and egress before a customer deployment.

FastAPI owns catalog policy and time-limited grants. A server sweep handles lost clients. Keep one process until coordination and leases are shared. Move durable catalog records to tenant-scoped PostgreSQL and use centralized quotas and cancellation when adding workers. Keep photo submit/status/cancel independent of live open/update/close. A future live worker should pin a stream to one worker and discard obsolete frames under load.

Rust WebAssembly now measures brightness and motion in-browser. See [local benchmarks](docs/performance.md). Evaluate native Rust for measured frame conversion or media transport bottlenecks. Compare a native worker with the existing platform codec path on identical consented sequences. Record capture, copy, conversion, queue, inference, encoding and display timestamps, p50/p95, memory, dropped frames and concurrent streams. Include boundary copies. Keep additional native services contingent on a repeatable end-to-end gain.

## Local commerce setup

The retailer workspace manages the local catalog. Choose New garment, upload a product photo, enter price and name and save. Use Edit to change data or confirm permanent local deletion. Hide temporarily with Visible. Avoid sensitive images. Photos are re-encoded to WebP by the browser and embedded in SQLite catalog records for this small demo. Add asset storage, server-side decoding limits and pagination before scaling. The bag stores IDs and quantities per browser tab. Prices are sample USD values in cents. A catalog update takes effect on shopper reload. There is no customer contact database or remote Shopify Admin synchronization.

Set optional variables in the backend PowerShell terminal **before** starting Uvicorn. Never commit credentials. Use only accounts and products authorized for testing.

```powershell
# Reuse the locally generated development token on this laptop if present
if (Test-Path .env.admin) { $env:ADMIN_TOKEN = (Get-Content .env.admin -Raw).Trim() }
$env:SIM_DELAY_MS = '40'
$env:SHOPIFY_DOMAIN = 'your-store.myshopify.com'
$env:SHOPIFY_STOREFRONT_TOKEN = Read-Host -MaskInput 'Storefront access token'
$env:NVIDIA_API_KEY = Read-Host -MaskInput 'NVIDIA prototype API key'
```

* Shopify uses [Storefront cartCreate](https://shopify.dev/docs/api/storefront/2026-07/mutations/cartCreate). Enter an existing numeric Shopify variant ID per garment in the editor. Verify the variant and local price before offering checkout. The Shopify checkout controls final prices and availability. Unsupported or unmapped items keep checkout disabled. No order is placed by the app.
* Optional [NVIDIA NIM](https://developer.nvidia.com/nim) sends product name and category after explicit retailer confirmation. Review drafts before saving. NVIDIA_MODEL defaults to meta/llama-3.3-70b-instruct. Check account access and cost limits before enabling. No camera media is sent. Keep provider variables unset for offline operation.
* Both integrations have mocked backend tests. Live credentials and vendor testing are pending.

## Demo security and credentials

For a Windows developer account run the following from the repository root. The script prompts locally and protects the key using Windows DPAPI. Use a newly issued key and revoke any previously shared key in the provider console.

```powershell
.\backend\configure-nvidia.ps1
```

The backend reads the encrypted file on the next authenticated draft request under the same Windows account. An explicit NVIDIA_API_KEY environment variable takes priority. Keep backend/.env.admin private as well. That local demo token remains a plaintext file. Use managed identity and secret storage before deployment.

The demo caps draft calls at 12 per minute, checkout calls at 30 per minute and failed retailer logins at 10 per tenant per minute. Limits are process-local and shared across users. The API bounds product write bodies at 420,000 bytes and other writes at 16 KiB. The outbound pool has a six-second request deadline. If Shopify returns a custom checkout domain, set SHOPIFY_CHECKOUT_HOST to its exact trusted hostname without a scheme or path.

The logo assets in frontend/public are logo.svg for light backgrounds, logo-dark.svg for dark backgrounds and mark.svg for the icon. Transparent PNGs are supplied for presentations. The wordmark uses Manrope lettering.
