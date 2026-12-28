import { useRef, useEffect, useState } from "react";
import * as T from "three";
import { cutout } from "../cutout";
import { gsap } from "gsap";
export default function Relief({ src }: { src: string }) {
  const holder = useRef<HTMLDivElement>(null),
    [ready, set] = useState(false);
  useEffect(() => {
    const host = holder.current!;
    let renderer: T.WebGLRenderer;
    try {
      renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      return;
    }
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(35, 1, 0.1, 50);
    const surface = document.createElement("canvas"),
      texture = new T.CanvasTexture(surface);
    texture.colorSpace = T.SRGBColorSpace;
    const geo = new T.PlaneGeometry(2.4, 2, 100, 90);
    const material = new T.MeshStandardMaterial({
      map: texture,
      alphaTest: 0.4,
      roughness: 0.9,
    });
    const mesh = new T.Mesh(geo, material);
    const key = new T.DirectionalLight(0xfff7f1, 1.9);
    key.position.set(-3, 4, 5);
    scene.add(new T.HemisphereLight(0xffffff, 0xd0c5ff, 1.95), key, mesh);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
    const canvas = renderer.domElement;
    canvas.tabIndex = 0;
    canvas.setAttribute(
      "aria-label",
      "3D relief. Drag or use arrow keys to rotate.",
    );
    const draw = () => renderer.render(scene, camera);
    const size = () => {
      const aspect = host.clientWidth / Math.max(host.clientHeight, 1);
      renderer.setSize(host.clientWidth, host.clientHeight);
      camera.aspect = aspect;
      camera.position.z = Math.max(4.2, 4.2 / aspect);
      camera.updateProjectionMatrix();
      draw();
    };
    const observer = new ResizeObserver(size);
    const image = new Image();
    image.onload = () => {
      cutout(surface, image);
      texture.needsUpdate = true;
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i),
          y = p.getY(i);
        p.setZ(
          i,
          0.32 * Math.exp(-2 * x * x) * (1 - 0.24 * y * y) +
            0.022 * Math.sin(x * 29 + y * 2),
        );
      }
      mesh.scale.x = Math.min(1, image.width / image.height / 1.2);
      mesh.scale.y = Math.min(1, (1.2 * image.height) / image.width);
      geo.computeVertexNormals();
      host.append(canvas);
      size();
      observer.observe(host);
      set(true);
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
        gsap.from(mesh.rotation, {
          y: -0.65,
          duration: 0.9,
          ease: "power3.out",
          onUpdate: draw,
        });
    };
    image.src = src;
    function rotate(x: number, y: number) {
      gsap.killTweensOf(mesh.rotation);
      mesh.rotation.y = T.MathUtils.clamp(mesh.rotation.y + x, -1, 1);
      mesh.rotation.x = T.MathUtils.clamp(mesh.rotation.x + y, -0.5, 0.5);
      draw();
    }
    canvas.onpointerdown = (e) => canvas.setPointerCapture(e.pointerId);
    canvas.onpointermove = (e) => {
      if (canvas.hasPointerCapture(e.pointerId))
        rotate(e.movementX * 0.009, e.movementY * 0.009);
    };
    canvas.onkeydown = (e) => {
      if (e.key === "ArrowLeft" || e.key === "ArrowRight")
        rotate(e.key === "ArrowLeft" ? -0.15 : 0.15, 0);
    };
    return () => {
      image.onload = null;
      observer.disconnect();
      gsap.killTweensOf(mesh.rotation);
      texture.dispose();
      material.dispose();
      geo.dispose();
      renderer.dispose();
      canvas.remove();
    };
  }, [src]);
  return (
    <div ref={holder} className="sculpt">
      {!ready && <img src={src} alt="" />}
      <small>{ready ? "3D relief · Drag to rotate" : "Product photo"}</small>
    </div>
  );
}
