import { z } from "zod";
import { handler } from "@/lib/api";
import { searchOffers } from "@/lib/search";

const input = z.object({ product: z.string().trim().min(2).max(300), priceInr: z.number().positive().nullable() });

export const POST = handler("search", input, ({ product, priceInr }) => searchOffers(product, priceInr));
