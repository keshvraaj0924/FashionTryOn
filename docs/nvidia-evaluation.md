# NVIDIA live try-on feasibility

## Decision

Keep the studio simulator. A replacement must accept arbitrary consenting shopper frames plus a selected garment, preserve identity through motion, support switching and return a continuous transformed stream. No matching hosted NVIDIA prototype endpoint was identified in this review. This finding is limited to the inspected public catalog and interfaces.

* The [developer offer](https://developer.nvidia.com/nim) concerns prototyping. Check account limits before running paid or production workloads.
* The [FLUX.2 Klein 4B](https://build.nvidia.com/black-forest-labs/flux_2-klein-4b/apireference) and [FLUX 3 Image Klein](https://build.nvidia.com/black-forest-labs/flux-3-image-klein/apireference) hosted preview schemas specify example IDs 0–3 for editing. They cannot receive the two arbitrary references needed here. Output is a single still.
* [Wan2.2 Animate](https://build.nvidia.com/wan-ai/wan2.2-animate-2-14b) targets character animation. Its listing did not establish a hosted live clothing replacement API. A [streaming vision language model](https://build.nvidia.com/playbooks/live-vlm-webui) analyzes video, which does not supply transformed frames.
* [NVIDIA's separately deployed image editing API](https://docs.nvidia.com/nim/visual-genai/latest/api/openai-image-editing.html) supports multiple references for Qwen Image Edit 2509/2511, FLUX.2 Klein 4B and FLUX 3 Image Klein. FLUX.2 Klein 4B was selected for a four-step still-image experiment. This is an engineering candidate, not a measured winner. It offers no demonstrated temporal consistency or exact garment fidelity.

## Laptop observations

Intel Core i5-1135G7, Iris Xe. HTTPS from the laptop with the Windows-protected credential and no customer media. Standalone calls include connection setup and downloading the response, measured by monotonic clock before JSON decoding. All of the following returned HTTP 200 with CONTENT_FILTERED. No generated image counted as successful.

| Hosted endpoint | Probe | Elapsed ms |
| --- | --- | --- |
| FLUX.2 Klein 4B | Preset 0, color edit | 3070, 2739 |
| FLUX.2 Klein 4B | Preset 2, color edit | 1838 |
| FLUX 3 Image Klein | Preset 1, season edit | 3860 |
| FLUX.2 Klein 4B | Text-only sweater generation control | 1588 |

These are filtered-response times. No inference p50, p95, camera-to-display measurement or quality score can be inferred. The private service was unavailable on loopback port 8001. The adapter has only been verified with mocked HTTP responses. No camera footage was uploaded and no live provider was enabled.

A separate rerun of frontend/bench-studio.mjs with synthetic 1280×720 video and a deliberate 40 ms simulated delay measured click-to-canvas write over 60 switches at 63.2 ms median, 82.2 ms p95. Video resize/readback had 32 samples at 2.9 ms median and 4.4 ms p95. See [methodology](performance.md).

## Reproduction

From backend with the updated requirements installed, each hosted command uses one account request by default. They use the same preset window example for future comparisons. The harness stops on the first unsuccessful response. It never retries automatically. Its new timings include decode and validation.

```powershell
.\.venv\Scripts\python.exe bench_nvidia.py flux.2-klein-4b
.\.venv\Scripts\python.exe bench_nvidia.py flux-3-image-klein
```

For a separately provisioned private FLUX.2 Klein 4B NIM exposed at http://127.0.0.1:8001/v1/images/edits, use the following command. It uses only the repository's synthetic portrait and cherry knit garment, makes no hosted fallback, and discards the result. It does not install a model or start a GPU service.

```powershell
.\.venv\Scripts\python.exe bench_nvidia.py private --count 6
```

Keep the experiment separate from the shopper surface. Before enabling any real deployment verify reference fidelity, commercial terms, consent, processing boundary and end-to-end timing on the actual target hardware.
