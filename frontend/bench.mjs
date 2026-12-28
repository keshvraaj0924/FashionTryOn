import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  console.log(browser.version());
  console.log(
    await page.evaluate(
      async (code) => {
        const { instance } = await WebAssembly.instantiate(
          new Uint8Array(code),
        );
        const { pixels, memory, analyze } = instance.exports;
        const bytes = new Uint8Array(memory.buffer, pixels(), 57600);
        const prev = new Uint8Array(14400);
        function js(d) {
          let l = 0,
            m = 0;
          for (let i = 0; i < 14400; i++) {
            let j = i * 4,
              y = (77 * d[j] + 150 * d[j + 1] + 29 * d[j + 2]) >> 8;
            l += y;
            m += Math.abs(y - prev[i]);
            prev[i] = y;
          }
          return Math.floor(l / 14400) | (Math.floor(m / 14400) << 8);
        }
        function rust(d) {
          bytes.set(d);
          return analyze();
        }
        const source = document.createElement("canvas"),
          out = document.createElement("canvas");
        source.width = 1280;
        source.height = 720;
        out.width = 160;
        out.height = 90;
        const s = source.getContext("2d"),
          ctx = out.getContext("2d", { willReadFrequently: true });
        const frames = Array.from({ length: 32 }, (_, i) => {
          const b = new Uint8ClampedArray(57600);
          for (let n = 0; n < b.length; n++)
            b[n] = (i * 17 + n * 31 + (n >> 5)) % 256;
          return b;
        });
        for (const f of frames) if (js(f) !== rust(f)) throw Error("mismatch");
        function stats(a) {
          a.sort((a, b) => a - b);
          return [
            a[Math.floor(a.length * 0.5)],
            a[Math.ceil(a.length * 0.95) - 1],
          ];
        }
        const A = [],
          B = [],
          C = [];
        function time(fn, a, i) {
          let start = performance.now();
          for (let j = 0; j < 100; j++) fn(frames[j % 32]);
          if (i >= 20) a.push((performance.now() - start) / 100);
        }
        for (let i = 0; i < 120; i++) {
          if (i % 2) {
            time(js, A, i);
            time(rust, B, i);
          } else {
            time(rust, B, i);
            time(js, A, i);
          }
        }
        for (let i = 0; i < 550; i++) {
          s.fillStyle = "rgb(" + (i % 255) + ",60,140)";
          s.fillRect(0, 0, 1280, 720);
          s.fillStyle = "white";
          s.fillRect(i, 20, 200, 500);
          const start = performance.now();
          ctx.drawImage(source, 0, 0, 160, 90);
          rust(ctx.getImageData(0, 0, 160, 90).data);
          if (i >= 50) C.push(performance.now() - start);
        }
        return {
          js: stats(A),
          wasmWithCopy: stats(B),
          canvasAndWasm: stats(C),
        };
      },
      Array.from(readFileSync("public/frame.wasm")),
    ),
  );
} finally {
  await browser.close();
}
