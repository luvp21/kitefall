"use client";

import { useEffect, useState } from "react";
import { z } from "zod";
import { Chat } from "./Chat";

const cartSchema = z.object({ image: z.string().startsWith("data:image/jpeg;base64,"), hidden: z.number().int().nonnegative() });
export type CapturedCart = z.infer<typeof cartSchema>;

/** The Android app catches this address and closes the panel. */
export const CLOSE_URL = "badabhai://close";
const CART_EVENT = "badabhai:cart";

declare global {
  interface Window { badaBhaiCart?: unknown }
}

/** The Android app puts each new cart on `window`, already free of private details. Every cart starts a fresh conversation. */
export function BubblePanel() {
  const [visit, setVisit] = useState<{ id: number; cart: CapturedCart | null }>({ id: 0, cart: null });

  useEffect(() => {
    function readCart() {
      const cart = cartSchema.safeParse(window.badaBhaiCart);
      setVisit(({ id }) => ({ id: id + 1, cart: cart.success ? cart.data : null }));
    }
    readCart();
    window.addEventListener(CART_EVENT, readCart);
    return () => window.removeEventListener(CART_EVENT, readCart);
  }, []);

  if (visit.cart) return <Chat key={visit.id} cart={visit.cart} />;
  return (
    <div className="book">
      <header className="cover"><h1>Bada Bhai</h1><a href={CLOSE_URL}>Band karo</a></header>
      <main className="page"><p className="looking" role="status">Cart dekh raha hoon…</p></main>
    </div>
  );
}
