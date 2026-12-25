import { z } from "zod";
import { handler } from "@/lib/api";
import { readingFor } from "@/lib/cart";
import { readCart } from "@/lib/readCart";

const MAX_IMAGE_CHARS = 2_000_000;
const input = z.object({ image: z.string().max(MAX_IMAGE_CHARS).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/) });

/** Reads a cart screenshot. The picture is never stored. */
export const POST = handler("cart", input, async ({ image }) => readingFor(await readCart(image)), MAX_IMAGE_CHARS + 1000);
