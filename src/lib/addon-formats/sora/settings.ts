import type { AddonField } from "../shared/text";

// Modules marked `settings: true` keep their options as plain constants between two comments:
//
//   // Settings start
//   const serverUrl = "http://"; // Address of your server
//   // Settings end
//
// Harbor shows those as fields and writes the answers back into the same lines.
const BLOCK = /(\/\/\s*settings?\s*start[^\n]*\n)([\s\S]*?)(\/\/\s*settings?\s*end)/i;
const LINE =
  /^([ \t]*(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*)("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|true|false|-?\d+(?:\.\d+)?)(\s*;?[ \t]*(?:\/\/[ \t]*([^\n]*))?)$/gm;

function readable(name: string): string {
  const spaced = name
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .replace(/[_$]+/g, " ")
    .trim()
    .toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function literal(raw: string): string {
  if (!/^["']/.test(raw)) return raw;
  try {
    return String(JSON.parse(`"${raw.slice(1, -1).replace(/\\'/g, "'").replace(/(^|[^\\])"/g, '$1\\"')}"`));
  } catch {
    return raw.slice(1, -1);
  }
}

export function soraFields(code: string): AddonField[] {
  const block = BLOCK.exec(code)?.[2];
  if (!block) return [];
  return [...block.matchAll(LINE)].slice(0, 40).map((m): AddonField => {
    const [, , key, value, , comment] = m;
    const base = { key, label: readable(key), description: comment?.trim().slice(0, 200) || undefined };
    if (value === "true" || value === "false")
      return { ...base, type: "toggle", defaultValue: value === "true" };
    const isPassword = /pass(word)?|token|secret|api_?key/i.test(key);
    return {
      ...base,
      type: "text",
      defaultValue: literal(value),
      ...(isPassword && { isPassword }),
    };
  });
}

export function fillSoraSettings(
  code: string,
  values: Record<string, string | boolean> | undefined,
): string {
  if (!values || !Object.keys(values).length) return code;
  return code.replace(BLOCK, (_, start: string, block: string, end: string) => {
    const filled = block.replace(LINE, (line, head, key, value, rest) => {
      const given = values[key as string];
      if (given === undefined || given === "") return line;
      if (value === "true" || value === "false")
        return `${head}${String(given) === "true"}${rest}`;
      if (!/^["']/.test(value))
        return /^-?\d+(\.\d+)?$/.test(String(given)) ? `${head}${given}${rest}` : line;
      return `${head}${JSON.stringify(String(given))}${rest}`;
    });
    return start + filled + end;
  });
}
