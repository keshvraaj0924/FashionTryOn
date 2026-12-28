import { useEffect, useState } from "react";
export function Meter({ video }: { video: HTMLVideoElement }) {
  const [label, setLabel] = useState("");
  useEffect(() => {
    let done = false,
      id = 0,
      last = -Infinity,
      first = true;
    const canvas = document.createElement("canvas");
    canvas.width = 160;
    canvas.height = 90;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx || !video.requestVideoFrameCallback) return;
    async function init() {
      const { instance } = await WebAssembly.instantiateStreaming(
        fetch("/frame.wasm"),
      );
      if (done) return;
      const { memory, pixels, analyze } = instance.exports as unknown as {
        memory: WebAssembly.Memory;
        pixels: () => number;
        analyze: () => number;
      };
      const bytes = new Uint8Array(memory.buffer, pixels(), 57600);
      function sample(now: number) {
        if (done) return;
        id = video.requestVideoFrameCallback(sample);
        if (now - last < 100 || video.readyState < 2) return;
        last = now;
        ctx!.drawImage(video, 0, 0, 160, 90);
        bytes.set(ctx!.getImageData(0, 0, 160, 90).data);
        const result = analyze(),
          light = result & 255;
        setLabel(
          light < 55
            ? "Add light"
            : light > 222
              ? "Reduce glare"
              : !first && result >> 8 > 24
                ? "Hold steady"
                : "Lighting OK",
        );
        first = false;
      }
      id = video.requestVideoFrameCallback(sample);
    }
    void init().catch(() => setLabel(""));
    return () => {
      done = true;
      if (id) video.cancelVideoFrameCallback(id);
      canvas.width = 0;
    };
  }, [video]);
  return label ? <span data-meter="rust">{label}</span> : null;
}
