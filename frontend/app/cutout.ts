export function cutout(c: HTMLCanvasElement, img: HTMLImageElement) {
  const w = (c.width = img.width),
    h = (c.height = img.height),
    ctx = c.getContext("2d")!;
  ctx.drawImage(img, 0, 0);
  const pixels = ctx.getImageData(0, 0, w, h),
    d = pixels.data,
    queue = [0, w - 1, w * h - 1, w * (h - 1)];
  while (queue.length) {
    const i = queue.pop()!,
      j = i * 4;
    if (!d[j + 3] || Math.min(d[j], d[j + 1], d[j + 2]) < 244) continue;
    d[j + 3] = 0;
    if (i % w) queue.push(i - 1);
    if (i % w < w - 1) queue.push(i + 1);
    queue.push(i - w, i + w);
  }
  ctx.putImageData(pixels, 0, 0);
}
