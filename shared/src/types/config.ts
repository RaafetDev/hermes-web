export type ConfigJsonValue = null | boolean | number | string | ConfigJsonValue[] | { [key: string]: ConfigJsonValue };

export interface ConfigSchemaField {
  type: string;
  description?: string | null;
  category?: string | null;
  options?: string[] | null;
  searchable?: boolean;
  clearable?: boolean;
}

export interface ConfigSchemaResponse {
  fields: Record<string, ConfigSchemaField>;
  category_order: string[];
}

export interface RawConfigResponse {
  path?: string | null;
  yaml?: string | null;
}

export interface ConfigSnapshot {
  values: Record<string, ConfigJsonValue>;
  schema: ConfigSchemaResponse | null;
  defaults: Record<string, ConfigJsonValue> | null;
  path: string | null;
}

export interface ConfigRow {
  key: string;
  label: string;
  category: string;
  description: string;
  type: string;
  value: ConfigJsonValue | undefined;
  defaultValue: ConfigJsonValue | undefined;
  options: readonly string[];
  searchable: boolean;
  clearable: boolean;
  uncovered: boolean;
}
