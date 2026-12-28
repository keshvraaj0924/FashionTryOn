"use client";
import Editor from "./editor";
import { useState } from "react";
import { actionError, request, type Stats, type Garment } from "../api";
export default function Admin() {
  const [editing, edit] = useState<Garment | null | undefined>();
  const [token, key] = useState(""),
    [stats, setStats] = useState<Stats>(),
    [rows, setRows] = useState<Garment[]>([]),
    [error, say] = useState(""),
    [busy, wait] = useState(false);
  async function refresh(item?: Garment) {
    wait(true);
    say("");
    try {
      if (item)
        await request("admin/catalog/" + item.id, token, "PATCH", {
          enabled: !item.enabled,
        });
      const [items, data] = await Promise.all([
        request<Garment[]>("admin/catalog", token),
        request<Stats>("admin/stats", token),
      ]);
      setRows(items);
      setStats(data);
    } catch (e) {
      say(actionError(e, "catalog"));
    } finally {
      wait(false);
    }
  }
  return (
    <main className="admin">
      <a href="/" title="Back to studio">
        <img className="wordmark" src="/logo.svg" alt="FashionTryon" />
      </a>
      <h1>Retailer workspace</h1>
      <section>
        {stats && editing !== undefined ? (
          <Editor
            token={token}
            item={editing ?? undefined}
            close={(reload) => {
              edit(undefined);
              if (reload) void refresh();
            }}
          />
        ) : stats ? (
          <>
            <div className="sectionTitle">
              <h2>Garment catalog</h2>
              <button onClick={() => location.reload()}>Sign out</button>
            </div>
            <p>
              {stats.active} active sessions · {stats.completed} simulations
              completed{" "}
              <button disabled={busy} onClick={() => refresh()}>
                Refresh
              </button>
            </p>
            <button
              className="primary"
              disabled={busy}
              onClick={() => edit(null)}
            >
              New garment
            </button>
            <a href="/shop">View shop ↗</a>
            {rows.map((x) => (
              <div className="row" key={x.id}>
                <img src={x.image} alt="" />
                <span>
                  {x.name} · ${(x.price / 100).toFixed(2)}
                </span>
                <button disabled={busy} onClick={() => edit(x)}>
                  Edit
                </button>
                <button
                  disabled={busy}
                  aria-pressed={x.enabled}
                  onClick={() => refresh(x)}
                >
                  {x.enabled ? "Visible" : "Hidden"}
                </button>
              </div>
            ))}
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              refresh();
            }}
          >
            <label>
              Retailer token
              <input
                required
                type="password"
                value={token}
                onChange={(e) => key(e.target.value)}
              />
            </label>
            <button className="primary" disabled={busy}>
              Sign in
            </button>
          </form>
        )}
        <p role="status">{error}</p>
      </section>
    </main>
  );
}
