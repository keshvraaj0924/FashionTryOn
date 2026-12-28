"use client";
import { useState, useEffect, useRef } from "react";
import dynamic from "next/dynamic";
import {
  ArrowUpRight,
  ShoppingBag,
  ArrowLeft,
  ArrowRight,
  ScanLine,
  X,
} from "lucide-react";
import { actionError, request, type Garment } from "../api";
import "./shop.css";
const Relief = dynamic(() => import("./relief"), { ssr: false });
const price = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
    n / 100,
  );
export default function Shop() {
  const [items, list] = useState<Garment[]>([]),
    [idx, focus] = useState(0),
    [bag, update] = useState<Record<string, number>>({}),
    [connected, connect] = useState(false),
    [status, say] = useState("Loading collection…"),
    [note, message] = useState(""),
    [busy, wait] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    request<Garment[]>("catalog")
      .then((rows) => {
        list(rows);
        say(rows.length ? "" : "Collection currently empty.");
      })
      .catch(() => say("Collection unavailable."));
    request<{ connected: boolean }>("shop")
      .then((data) => connect(data.connected))
      .catch(() => {});
    try {
      const b = JSON.parse(sessionStorage.getItem("bag") || "{}");
      if (b && typeof b === "object") update(b);
    } catch {}
  }, []);
  const item = items[idx],
    lines = items.filter(
      (x) => Number.isInteger(bag[x.id]) && bag[x.id] > 0 && bag[x.id] <= 20,
    );
  function change(x: Garment, step: number) {
    const next = {
      ...bag,
      [x.id]: Math.max(0, Math.min(20, (bag[x.id] || 0) + step)),
    };
    update(next);
    message("");
    try {
      sessionStorage.setItem("bag", JSON.stringify(next));
    } catch {}
  }
  async function checkout() {
    wait(true);
    try {
      const data = await request<{ url: string }>("checkout", "", "POST", {
        lines: lines.map(({ id }) => ({ id, quantity: bag[id] })),
      });
      location.assign(data.url);
    } catch (e) {
      message(actionError(e, "checkout"));
      wait(false);
    }
  }
  return (
    <main className="shop">
      <div className="shopbar">
        <a className="brand" href="/shop">
          <img className="wordmark" src="/logo.svg" alt="FashionTryon" />
          <span> / Shop</span>
        </a>
        <a href="/">
          <ScanLine /> Studio
        </a>
        <button onClick={() => drawer.current?.showModal()}>
          <ShoppingBag /> Bag ({lines.reduce((n, x) => n + bag[x.id], 0)})
        </button>
      </div>
      {status ? (
        <p>{status}</p>
      ) : (
        <>
          <div className="feature">
            <div className="copy">
              <b>THE EDIT　 /　 {String(idx + 1).padStart(2, "0")}</b>
              <h1>{item.name}</h1>
              <strong>{price(item.price)}</strong>
              <p>{item.description || item.category}</p>
              <div>
                <button
                  className="primary"
                  onClick={() => {
                    change(item, 1);
                    drawer.current?.showModal();
                  }}
                >
                  Add to bag <ShoppingBag />
                </button>
                <a href={"/?try=" + item.id}>
                  Try on <ArrowUpRight />
                </a>
              </div>
            </div>
            <Relief key={item.id} src={item.image} />
            <div className="arrows">
              {[-1, 1].map((d) => (
                <button
                  className="circle"
                  key={d}
                  aria-label={d < 0 ? "Previous" : "Next"}
                  onClick={() => focus((idx + items.length + d) % items.length)}
                >
                  {d < 0 ? <ArrowLeft /> : <ArrowRight />}
                </button>
              ))}
            </div>
          </div>
          <h2>Shop the collection</h2>
          <div className="collection">
            {items.map((x, i) => (
              <button
                key={x.id}
                aria-pressed={idx === i}
                onClick={() => {
                  focus(i);
                  window.scrollTo(0, 0);
                }}
              >
                <img alt="" src={x.image} />
                <span>{x.name}</span>
                {price(x.price)}
              </button>
            ))}
          </div>
        </>
      )}
      <dialog ref={drawer}>
        <button
          aria-label="Close bag"
          style={{ float: "right" }}
          onClick={() => drawer.current?.close()}
        >
          <X />
        </button>
        <h2>Your bag</h2>
        {!lines.length ? (
          <p>Your bag is empty.</p>
        ) : (
          <>
            {lines.map((x) => (
              <div className="row" key={x.id}>
                <img src={x.image} alt="" />
                <div>
                  {x.name}
                  <br />
                  {price(x.price * bag[x.id])}
                </div>
                <button
                  disabled={busy}
                  aria-label={"Remove one " + x.name}
                  onClick={() => change(x, -1)}
                >
                  −
                </button>
                {bag[x.id]}
                <button
                  disabled={busy || bag[x.id] >= 20}
                  aria-label={"Add one " + x.name}
                  onClick={() => change(x, 1)}
                >
                  +
                </button>
              </div>
            ))}
            <h3>
              Subtotal　
              {price(lines.reduce((n, x) => n + x.price * bag[x.id], 0))}
            </h3>
            {connected && lines.every((x) => x.variant) ? (
              <>
                <p>Confirm price and availability on Shopify.</p>
                <button className="primary" disabled={busy} onClick={checkout}>
                  Continue to Shopify
                </button>
              </>
            ) : (
              <p>
                Preview only · Shopify checkout is unavailable for this bag.
              </p>
            )}
            <p role="status">{note}</p>
          </>
        )}
      </dialog>
    </main>
  );
}
