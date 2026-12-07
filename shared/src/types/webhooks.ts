export interface WebhooksResponse {
  enabled: boolean;
  base_url?: string | null;
  subscriptions?: WebhookSubscription[] | null;
}

export interface WebhookSubscription {
  name: string;
  description?: string | null;
  events?: string[] | null;
  deliver?: string | null;
  deliver_only?: boolean | null;
  prompt?: string | null;
  skills?: string[] | null;
  created_at?: string | null;
  url: string;
  secret_set?: boolean | null;
  enabled?: boolean | null;
}

export interface CreateWebhookRequest {
  name: string;
  description?: string | null;
  events?: string[] | null;
  prompt?: string | null;
  skills?: string[] | null;
  deliver?: string | null;
  deliver_only?: boolean | null;
  deliver_chat_id?: string | null;
  secret?: string | null;
}

export interface WebhooksToggleRequest { enabled: boolean; }
export interface WebhookToggleSubscriptionRequest { enabled: boolean; }
export interface DeleteWebhookResponse { ok: boolean; }

export interface MessagingPlatformUpdate {
  enabled?: boolean | null;
  env?: Record<string, string>;
  clear_env?: string[];
  profile?: string | null;
}

export interface MessagingPlatformUpdateResponse {
  ok: boolean;
  platform?: string | null;
  hot_served?: boolean;
  live?: { applied?: boolean; state?: string | null; detail?: string | null } | null;
}
