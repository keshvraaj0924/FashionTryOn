"use client";
import { useState } from "react";
import { request, type Stats, type Garment } from "../api";
export default function Admin() {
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
    } catch {
      say("Unable to access catalog. Check the retailer token and service.");
    } finally {
      wait(false);
    }
  }
  return (
    <main className="admin">
      <a href="/">← Back to studio</a>
      <h1>Retailer workspace</h1>
      <section>
        {stats ? (
          <>
            <div className="sectionTitle">
              <h2>Catalog visibility</h2>
              <button onClick={() => location.reload()}>Sign out</button>
            </div>
            <p>
              {stats.active} active sessions · {stats.completed} simulations
              completed{" "}
              <button disabled={busy} onClick={() => refresh()}>
                Refresh
              </button>
            </p>
            {rows.map((x) => (
              <div className="row" key={x.id}>
                <img src={x.image} alt="" />
                {x.name}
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
