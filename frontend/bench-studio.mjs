// Instrument synthetic Chromium video only. Never grant a real camera.
import { chromium } from "playwright";
const browser = await chromium.launch({
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  await page.goto("http://localhost:3000");
  await page.locator(".product").first().waitFor();
  await page.getByText("Start camera", { exact: true }).click();
  await page.locator("[data-meter=rust]").waitFor();
  await page.locator(".bottom .primary").click();
  await page.locator(".overlay").waitFor();
  await page.waitForTimeout(500);
  console.log(
    await page.evaluate(async () => {
      const video = document.querySelector("video"),
        proto = CanvasRenderingContext2D.prototype;
      const put = proto.putImageData,
        draw = proto.drawImage;
      const samples = [],
        switches = [];
      let t, complete;
      proto.drawImage = function (...args) {
        if (args[0] === video) t = performance.now();
        return draw.apply(this, args);
      };

      // Measure canvas resize and readback separately from the kernel.
      const read = proto.getImageData;
      proto.getImageData = function (...args) {
        const result = read.apply(this, args);
        if (this.canvas.width === 160) samples.push(performance.now() - t);
        return result;
      };
      proto.putImageData = function (...args) {
        const result = put.apply(this, args);
        if (this.canvas.classList.contains("overlay")) complete?.();
        return result;
      };
      const controls = document.querySelectorAll(".product");
      for (let n = 0; n < 65; n++) {
        const start = performance.now();
        await new Promise((resolve, reject) => {
          const id = setTimeout(() => reject(Error("stalled switch")), 3000);
          complete = () => {
            clearTimeout(id);
            resolve();
          };
          controls[(n + 1) % controls.length].click();
        });
        if (n >= 5) switches.push(performance.now() - start);
      }
      const stats = (a) => {
        a.sort((x, y) => x - y);
        return [
          a.length,
          a[Math.floor(a.length * 0.5)],
          a[Math.ceil(a.length * 0.95) - 1],
        ];
      };
      return {
        width: video.videoWidth,
        height: video.videoHeight,
        readback: stats(samples),
        switchToCanvasWrite: stats(switches),
      };
    }),
  );
  await page.getByText("End session").click();
} finally {
  await browser.close();
}
