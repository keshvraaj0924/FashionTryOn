# Laptop media benchmark

Windows, i5-1135G7, Iris Xe, Rust 1.100.1, Playwright Chromium 161.0.8219.4 headless. Synthetic inputs only. Browser GPU acceleration was not established.

## Reproduce

From the repository root with Rust and Node installed, after frontend npm ci:

```powershell
rustup target add wasm32-unknown-unknown
rustc --target wasm32-unknown-unknown --crate-type cdylib -O -C panic=abort -C strip=symbols media/frame.rs -o frontend/public/frame.wasm
cd frontend
node bench.mjs
```

The shipped module has fixed per-instance memory for 160×90 RGBA and previous luma. Camera lifecycle owns the instance. No server round trip, frame retention between sessions or unbounded queue. Video playback remains independent. At most ten callbacks per second perform sample analysis. Unsupported WebAssembly or video callbacks omit the guidance. Whole-frame average brightness and motion are heuristic.

The harness checks output equivalence on 32 deterministic frames. Each kernel sample averages 100 operations, alternating order and excluding 20 warm-up batches. Values below are p50 / p95 in milliseconds over 100 batches. Rust includes copying input bytes. The last column measures 500 individual draw, read and Rust calls after 50 warmups using a synthetic moving canvas at 1280×720. Browser timer resolution limits precision.

| Run | JavaScript | Rust + copy | Canvas path |
|---|---|---|---|
| 1 | .059 / .115 | .041 / .066 | .4 / .7 |
| 2 | .053 / .073 | .038 / .058 | .5 / .8 |
| 3 | .069 / .128 | .048 / .090 | .5 / .6 |

## Studio measurements

With eight original enabled fixtures, the development server on localhost port 3000 and backend SIM_DELAY_MS=40, run `node bench-studio.mjs` in frontend. This uses a Chromium fake camera and creates a local shopper session. It increments the completed simulation counter. Exclude five warmups. In one local run with 1280×720 video:

| Measurement | N | p50 ms | p95 ms |
|---|---:|---:|---:|
| Video draw to end of pixel readback, before analysis | 32 | 2.7 | 3.7 |
| Programmatic product click to overlay canvas write | 60 | 61.8 | 80.8 |

Readback from moving video cost more than the canvas benchmark. Keep sampling sparse and evaluate a transferable VideoFrame worker on target kiosk browsers before increasing resolution or rate. The switch includes the configured 40 ms wait, local network, decode and canvas write. Neither benchmark covers sensor capture, physical display scanout, human input delay, real AI, or concurrent users. The ordinary backend default is 350 ms for exercising cancellation. No production SLA is implied.
