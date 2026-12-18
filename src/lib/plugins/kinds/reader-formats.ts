import type { AddonField } from "@/lib/addon-formats/shared/text";
import { PluginError } from "@/lib/streams/plugins/types";
import type { SettingsField } from "../types";

/** The settings an Aidoku source or LNReader plugin has, as the settings window draws them. */
export function settingsOf(fields: AddonField[]): SettingsField[] {
  return fields.map((field): SettingsField => {
    const { key, label, description } = field;
    if (field.type === "toggle")
      return { type: "toggle", key, label, description, defaultValue: field.defaultValue === true };
    const defaultValue = String(field.defaultValue);
    if (field.type === "select")
      return {
        type: "select",
        key,
        label,
        description,
        defaultValue,
        options: field.options ?? [],
      };
    return { type: "text", key, label, description, defaultValue, isPassword: field.isPassword };
  });
}

/** These installers already say what went wrong in plain words. */
export function installError(error: unknown): PluginError {
  return new PluginError("not-supported", error instanceof Error ? error.message : String(error));
}
