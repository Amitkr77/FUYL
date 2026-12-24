import { redirect } from "next/navigation";

/**
 * The bare address is for customers: src/proxy.ts sends them to the booking form
 * (keeping UTM tags) and signed-in experts to their dashboard before this renders.
 * This is only a fallback. The expert entry page is /experts.
 */
export default function Home() {
  redirect("/book");
}
