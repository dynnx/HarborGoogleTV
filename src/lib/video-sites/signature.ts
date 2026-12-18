import { bytesOf } from "./http";
import { rsaSha512Valid } from "./rsa";

export type SignatureResult = "valid" | "invalid" | "unsigned";

/** Grayjay signs the script file with RSA and SHA-512. The shell step that signs drops line breaks
 *  from the end of the file first, so both readings of the file are tried. */
export async function checkSignature(
  script: string,
  signature: string,
  publicKey: string,
): Promise<SignatureResult> {
  if (!signature && !publicKey) return "unsigned";
  if (!signature || !publicKey) return "invalid";
  try {
    const spki = bytesOf(publicKey.replace(/-----[^-]+-----|\s+/g, ""));
    const mark = bytesOf(signature.replace(/\s+/g, "")) as BufferSource;
    const texts = new Set([script, script.replace(/\n+$/, "")]);
    // A browser only offers its own check on a secure address. Harbor Server at home is often not one.
    if (!crypto.subtle)
      return [...texts].some((text) => rsaSha512Valid(spki, mark as Uint8Array, text))
        ? "valid"
        : "invalid";
    const key = await crypto.subtle.importKey(
      "spki",
      spki as BufferSource,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-512" },
      false,
      ["verify"],
    );
    for (const text of texts) {
      if (
        await crypto.subtle.verify(
          "RSASSA-PKCS1-v1_5",
          key,
          mark,
          new TextEncoder().encode(text) as BufferSource,
        )
      )
        return "valid";
    }
  } catch {
    return "invalid";
  }
  return "invalid";
}
