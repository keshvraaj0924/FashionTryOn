# Local simulator API

Run these PowerShell commands from `backend/` with Python 3.12 installed.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
# Optional retailer access. Enter the same private value in the retail UI.
$env:ADMIN_TOKEN = Read-Host -MaskInput "Retailer token"
.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000 --no-access-log
```

Use PowerShell 7 for `-MaskInput`. Pick a long, random URL-safe value. Omit the token command to disable administration. Use one process only. Sessions, cancellation signals and the completed selection counter live in that process and reset on restart. Catalog visibility persists in `studio.sqlite3` under a composite tenant and garment key. Set `STUDIO_DB` to another path or `:memory:` to isolate a demo.

## Contract

All routes use `/api/v1`. The default storefront is public. Setting a distinct `SECOND_ADMIN_TOKEN` also provisions a test storefront selected by the `X-Store: second` request header. The store header chooses the public storefront. Every privileged request also requires an appropriate `Authorization: Bearer <token>` for that storefront. The eight initial images are shared public fixtures. Uploaded photos travel with their catalog record.

| Route | Authentication and behavior |
| --- | --- |
| GET /catalog | Public list of enabled garments |
| POST /sessions | Public, no body. Returns a random shopper token and fixed TTL in seconds |
| POST /select | Shopper. Send `{"garment_id":"default-1","revision":1}`. Returns the accepted selection after a simulated wait |
| DELETE /session | Shopper. Ends the session and interrupts pending work. Returns 204 |
| GET /admin/catalog | Retailer. Includes hidden garments |
| PATCH /admin/catalog/{id} | Retailer. Send `{"enabled":false}` to hide an item |
| POST /admin/catalog, PUT or DELETE /admin/catalog/{id} | Retailer. Create, replace or delete local garments |
| POST /admin/draft | Retailer. Optional NVIDIA copy draft |
| GET /shop, POST /checkout | Default storefront. Connection flag and Shopify cart creation |
| GET /admin/stats | Retailer. Counts of active sessions and successful simulated selections |

Send a strictly higher, positive integer revision for each selection, including retries. Higher accepted revisions interrupt pending work. A rejected garment does not consume a revision. Client code must discard stale responses already in transit. Each session moves from ready to rendering and back until ended or expired. A one-second sweep handles abandoned sessions. Requests also check the deadline before returning a result.

Failures use a JSON `detail` string. A 401 requires a valid token or fresh session, 403 denies retailer access, 404 means unavailable garment or store, 409 means stale revision, and 422 means invalid input. Use the following process environment settings for repeatable tests. Restart the server to apply them.

| Variable | Default | Experiment |
| --- | --- | --- |
| SESSION_TTL | 600 seconds | Set 10 to test expiry |
| SESSION_CAPACITY | 16 per store | Set 0 for 503 admission failure |
| SIM_DELAY_MS | 350 | Increase to observe switching |
| SIM_TIMEOUT_MS | 3000 | Set below or equal to delay for 504 |
| SIM_FAIL | 0 | Set 1 for 502 after simulated delay |

Shopper selection accepts metadata only. Retailer CRUD accepts garment images. No camera stream or output image is required. A real photo worker would need job submission, status, cancellation and deletion. A live worker would need a separate stream, session affinity, revision updates and teardown. Neither path is implemented. The local retailer token is a development role boundary. Public deployment needs staff identity, rate limits, protected storage, shared session coordination and a reviewed processing boundary.

## Verification

```powershell
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\ruff.exe check .
.\.venv\Scripts\ruff.exe format --check .
.\.venv\Scripts\python.exe main.py
git diff --exit-code -- openapi.json
```

The last two commands regenerate the contract and check for drift. Review and commit intentional contract changes together with the frontend types.
