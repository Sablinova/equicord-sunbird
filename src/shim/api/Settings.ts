import { Logger } from "../utils/Logger";

const log = new Logger("Shim:Settings");

export const enum OptionType {
    STRING = 0,
    NUMBER = 1,
    BIGINT = 2,
    BOOLEAN = 3,
    SELECT = 4,
    SLIDER = 5,
    COMPONENT = 6,
    CUSTOM = 7,
}

export interface SelectOption {
    label: string;
    value: string | number | boolean;
    default?: boolean;
}

export interface PluginSettingOption {
    type: OptionType;
    description: string;
    default?: unknown;
    options?: SelectOption[];
    placeholder?: string;
    multiline?: boolean;
    hidden?: boolean;
    restartNeeded?: boolean;
    markers?: number[];
    stickToMarkers?: boolean;
    onChange?: (value: unknown) => void;
    isValid?: (value: unknown) => boolean | string;
}

export type SettingsDefinition = Record<string, PluginSettingOption>;

export type InferSettingType<T extends PluginSettingOption> =
    T["type"] extends OptionType.BOOLEAN
        ? boolean
        : T["type"] extends OptionType.NUMBER | OptionType.SLIDER
          ? number
          : T["type"] extends OptionType.STRING
            ? string
            : unknown;

export type SettingsStore<T extends SettingsDefinition> = {
    [K in keyof T]: InferSettingType<T[K]>;
};

export interface DefinedSettings<T extends SettingsDefinition> {
    readonly def: T;
    readonly store: SettingsStore<T>;
    readonly plain: SettingsStore<T>;
}

const pluginSettingsRegistry: Record<string, Record<string, unknown>> = {};

export const Settings = {
    plugins: pluginSettingsRegistry,
};

export function registerPluginSettings(name: string, store: Record<string, unknown>): void {
    pluginSettingsRegistry[name] = store;
}

function toPhoenixSchema(
    def: SettingsDefinition
): { schema: Record<string, Phoenix.SettingSpec>; unsupportedKeys: string[] } {
    const schema: Record<string, Phoenix.SettingSpec> = {};
    const unsupportedKeys: string[] = [];

    for (const [key, opt] of Object.entries(def)) {
        if (opt.hidden) continue;

        switch (opt.type) {
            case OptionType.BOOLEAN:
                schema[key] = {
                    type: "switch",
                    title: key,
                    description: opt.description,
                    default: Boolean(opt.default ?? false),
                    onChange: opt.onChange as ((value: boolean) => void) | undefined,
                };
                break;
            case OptionType.STRING:
                schema[key] = {
                    type: "text",
                    title: key,
                    description: opt.description,
                    default: String(opt.default ?? ""),
                    multiline: opt.multiline,
                    onChange: opt.onChange as ((value: string) => void) | undefined,
                };
                break;
            case OptionType.NUMBER:
            case OptionType.SLIDER:
                schema[key] = {
                    type: "number",
                    title: key,
                    description: opt.description,
                    default: Number(opt.default ?? 0),
                    onChange: opt.onChange as ((value: number) => void) | undefined,
                };
                break;
            case OptionType.SELECT: {
                const options = (opt.options ?? []).map((o) => ({
                    value: String(o.value),
                    label: o.label,
                }));
                const defaultOption = opt.options?.find((o) => o.default) ?? opt.options?.[0];
                if (options.length > 0) {
                    schema[key] = {
                        type: "select",
                        title: key,
                        description: opt.description,
                        options,
                        default: String(opt.default ?? defaultOption?.value ?? options[0].value),
                        onChange: opt.onChange as ((value: string) => void) | undefined,
                    };
                } else {
                    schema[key] = {
                        type: "text",
                        title: key,
                        description: opt.description,
                        default: String(opt.default ?? ""),
                    };
                }
                break;
            }
            default:
                unsupportedKeys.push(key);
                break;
        }
    }

    return { schema, unsupportedKeys };
}

/**
 * Maps an Equicord `definePluginSettings(...)` definition onto `phoenix.settings.define`
 * with override persistence in `phoenix.storage` (so programmatic writes like
 * `settings.store.flag = !settings.store.flag` persist cleanly across reads).
 */
export function definePluginSettings<T extends SettingsDefinition>(def: T): DefinedSettings<T> {
    const { schema, unsupportedKeys } = toPhoenixSchema(def);
    const nativeSettings = Object.keys(schema).length > 0 ? phoenix.settings.define(schema) : {};

    if (unsupportedKeys.length > 0) {
        log.warn(
            `Settings [${unsupportedKeys.join(", ")}] use non-primitive OptionTypes; falling back to phoenix.storage.`
        );
    }

    const storagePrefix = "__eq_setting__:";
    const overrides: Record<string, unknown> = {};

    const store = new Proxy({} as SettingsStore<T>, {
        get(_target, prop: string) {
            if (prop in overrides) return overrides[prop];
            const stored = phoenix.storage.get(`${storagePrefix}${prop}`);
            if (stored !== undefined) return stored;
            if (prop in nativeSettings) {
                return (nativeSettings as Record<string, unknown>)[prop];
            }
            return def[prop]?.default;
        },
        set(_target, prop: string, value: unknown) {
            overrides[prop] = value;
            phoenix.storage.set(`${storagePrefix}${prop}`, value);
            if (def[prop]?.type === OptionType.SELECT && prop in nativeSettings) {
                try {
                    (nativeSettings as Record<string, unknown>)[prop] = String(value);
                } catch {
                    // Some native settings are read-only getters in Sunbird.
                }
            }
            return true;
        },
    });

    return { def, store, plain: store };
}
