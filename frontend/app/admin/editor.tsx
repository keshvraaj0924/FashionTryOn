import { useState } from "react";
import { request, type Garment } from "../api";
const empty = {
  id: "",
  name: "",
  category: "Dresses",
  description: "",
  variant: "",
  price: 0,
  image: "",
  enabled: true,
};
export default function Editor({
  item,
  token,
  close,
}: {
  item?: Garment;
  token: string;
  close: (reload: boolean) => void;
}) {
  const [draft, set] = useState(item || empty),
    [busy, wait] = useState(false),
    [note, say] = useState("");
  async function upload(file?: File) {
    if (!file) return;
    wait(true);
    say("");
    try {
      if (file.size > 8000000) throw Error();
      const image = await createImageBitmap(file);
      const canvas = document.createElement("canvas"),
        scale = Math.min(1, 600 / Math.max(image.width, image.height));
      canvas.width = image.width * scale;
      canvas.height = image.height * scale;
      canvas
        .getContext("2d")!
        .drawImage(image, 0, 0, canvas.width, canvas.height);
      image.close();
      const url = canvas.toDataURL("image/webp", 0.86);
      if (url.length > 400000 || !url.startsWith("data:image/webp"))
        throw Error();
      set((d) => ({ ...d, image: url }));
    } catch {
      say("Use a smaller JPG, PNG or WebP under 8 MB.");
    } finally {
      wait(false);
    }
  }
  async function generate() {
    if (
      !confirm(
        "Send only this product name and category to NVIDIA for a description?",
      )
    )
      return;
    wait(true);
    say("");
    try {
      const data = await request<{ description: string }>(
        "admin/draft",
        token,
        "POST",
        { name: draft.name, category: draft.category },
      );
      set((d) => ({ ...d, description: data.description }));
    } catch {
      say(
        "Draft unavailable. Check NVIDIA_API_KEY or write your own description.",
      );
    } finally {
      wait(false);
    }
  }
  async function save(remove = false) {
    if (
      remove &&
      !confirm(
        "Delete " +
          item?.name +
          " from this local catalog? This cannot be undone.",
      )
    )
      return;
    const { id, ...data } = draft;
    wait(true);
    say("");
    try {
      await request(
        "admin/catalog" + (id ? "/" + id : ""),
        token,
        remove ? "DELETE" : id ? "PUT" : "POST",
        remove ? undefined : data,
      );
      close(true);
    } catch {
      say("Could not save. Check the fields and your retailer access.");
    } finally {
      wait(false);
    }
  }
  return (
    <form
      className="editor"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <h2>{item ? "Edit garment" : "New garment"}</h2>
      <fieldset disabled={busy}>
        {draft.image && <img width="120" src={draft.image} alt="Product" />}
        <label>
          Product photo · white or transparent background
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            required={!draft.image}
            onChange={(e) => upload(e.target.files?.[0])}
          />
        </label>
        <label>
          Product name
          <input
            required
            maxLength={90}
            value={draft.name}
            onChange={(e) => set({ ...draft, name: e.target.value })}
          />
        </label>
        <label>
          Category
          <select
            value={draft.category}
            onChange={(e) => set({ ...draft, category: e.target.value })}
          >
            {["Dresses", "Tops", "Jackets", "Knitwear"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label>
          Price in USD
          <input
            type="number"
            min=".01"
            max="1000000"
            step=".01"
            required
            defaultValue={draft.price / 100}
            onChange={(e) =>
              set({ ...draft, price: Math.round(Number(e.target.value) * 100) })
            }
          />
        </label>
        <label>
          Shopify variant ID (optional)
          <input
            pattern="[0-9]*"
            maxLength={22}
            value={draft.variant}
            onChange={(e) => set({ ...draft, variant: e.target.value })}
          />
        </label>
        <label>
          Description
          <textarea
            rows={3}
            maxLength={400}
            value={draft.description}
            onChange={(e) => set({ ...draft, description: e.target.value })}
          />
        </label>
        <button type="button" disabled={!draft.name.trim()} onClick={generate}>
          Draft with NVIDIA
        </button>
        <p role="status">{note}</p>
        <button type="submit" className="primary" disabled={!draft.image}>
          Save garment
        </button>
        <button type="button" onClick={() => close(false)}>
          Cancel
        </button>
        {item && (
          <button
            type="button"
            style={{ color: "#b02445" }}
            onClick={() => save(true)}
          >
            Delete garment
          </button>
        )}
      </fieldset>
    </form>
  );
}
