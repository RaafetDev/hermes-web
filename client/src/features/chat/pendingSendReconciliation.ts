/**
 * Source-aligned receipt reconciliation primitives from Android ChatSendStore.kt.
 *
 * These helpers deliberately do not dispatch, retry, persist, or infer delivery.
 * A send is confirmed only by a durable transcript identity already established
 * by the transcript merger, an exact gateway row ID, or an exact submission ID.
 */

export type PendingSendState =
  | "QUEUED"
  | "PARKED"
  | "SENDING"
  | "ACCEPTED"
  | "UNKNOWN"
  | "REJECTED";

export interface PendingSendReceipt {
  id: string;
  state: PendingSendState;
  userRowId: number | null;
  requiresExactReconciliation: boolean;
}

export interface DurableUserMessageIdentity {
  id: string;
  role: string;
  canonicalRestId: string | null;
  serverRowId: number | null;
  submissionId: string | null;
}

export interface ReceiptMessageIdentity {
  id: string;
  canonicalRestId: string | null;
}

const RECONCILABLE_STATES = new Set<PendingSendState>([
  "SENDING",
  "ACCEPTED",
  "UNKNOWN"
]);

/**
 * Confirm receipts using aliases produced by the transcript merge.
 * Content matching must happen before this function; this function only consumes
 * identities that the merge has already mapped to durable REST rows.
 */
export function pendingSendIdsConfirmedByDurableAliases(
  confirmedAliases: readonly DurableUserMessageIdentity[],
  pending: readonly PendingSendReceipt[]
): Set<string> {
  const durableUserRows = confirmedAliases.filter(
    (message) => message.role === "USER" && message.canonicalRestId !== null
  );
  const durableUserAliasIds = new Set(durableUserRows.map((message) => message.id));
  const durableUserRowIds = new Set(
    durableUserRows.flatMap((message) => message.serverRowId === null ? [] : [message.serverRowId])
  );
  const durableSubmissionIds = new Set(
    durableUserRows.flatMap((message) => message.submissionId === null ? [] : [message.submissionId])
  );

  const confirmed = new Set<string>();
  for (const receipt of pending) {
    if (!RECONCILABLE_STATES.has(receipt.state)) continue;

    if (receipt.userRowId !== null) {
      if (durableUserRowIds.has(receipt.userRowId)) confirmed.add(receipt.id);
      continue;
    }

    if (durableSubmissionIds.has(receipt.id)) {
      confirmed.add(receipt.id);
      continue;
    }

    if (
      receipt.state !== "UNKNOWN" &&
      !receipt.requiresExactReconciliation &&
      durableUserAliasIds.has(receipt.id)
    ) {
      confirmed.add(receipt.id);
    }
  }
  return confirmed;
}

/** Exact prompt.submit user_row_id receipt reconciliation. */
export function pendingSendIdsConfirmedByRowIds(
  pageRowIds: ReadonlySet<number>,
  pending: readonly PendingSendReceipt[]
): Set<string> {
  return new Set(
    pending
      .filter((receipt) =>
        RECONCILABLE_STATES.has(receipt.state) &&
        receipt.userRowId !== null &&
        pageRowIds.has(receipt.userRowId)
      )
      .map((receipt) => receipt.id)
  );
}

/** Exact session-authority display_metadata.submission_id reconciliation. */
export function pendingSendIdsConfirmedBySubmissionIds(
  pageSubmissionIds: ReadonlySet<string>,
  pending: readonly PendingSendReceipt[]
): Set<string> {
  return new Set(
    pending
      .filter((receipt) =>
        RECONCILABLE_STATES.has(receipt.state) &&
        pageSubmissionIds.has(receipt.id)
      )
      .map((receipt) => receipt.id)
  );
}

/** A server row ID is durable proof and must never be downgraded to UNKNOWN. */
export function canDemoteAcceptedReceipt(receipt: PendingSendReceipt): boolean {
  return receipt.userRowId === null;
}

/** Keep uncertain/rejected local bubbles out of the normal transcript. */
export function messagesWithoutUnconfirmedReceipts<T extends ReceiptMessageIdentity>(
  messages: readonly T[],
  pending: readonly PendingSendReceipt[]
): T[] {
  const recoveryIds = new Set(
    pending
      .filter((receipt) => receipt.state === "UNKNOWN" || receipt.state === "REJECTED")
      .map((receipt) => receipt.id)
  );
  if (recoveryIds.size === 0) return [...messages];
  return messages.filter(
    (message) => !(recoveryIds.has(message.id) && message.canonicalRestId === null)
  );
}

/** QUEUED/PARKED and uncertain/rejected sends need user-visible recovery handling. */
export function pendingSendNeedsRecovery(receipt: PendingSendReceipt): boolean {
  return receipt.state !== "SENDING" && receipt.state !== "ACCEPTED";
}

/** Extract only a string-valued reason from the gateway's structured error.data object. */
export function refusalReasonOf(error: unknown): string | null {
  if (typeof error !== "object" || error === null || Array.isArray(error)) return null;
  const data = (error as Record<string, unknown>).data;
  if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
  const reason = (data as Record<string, unknown>).reason;
  return typeof reason === "string" ? reason : null;
}
