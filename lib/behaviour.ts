import type {
  ActivityEventType,
  BehaviourFeatures,
  NativePasteSignal,
} from "./types";

export type EditorTransactionInput = {
  features: BehaviourFeatures;
  previousCode: string;
  nextCode: string;
  starterCode: string;
  nativePaste: NativePasteSignal | null;
  keyEvents: number;
  elapsedSeconds: number;
  millisecondsSinceLastChange: number;
};

export type EditorTransactionResult = {
  features: BehaviourFeatures;
  eventType: ActivityEventType;
  source: "keyboard" | "clipboard" | "transaction";
  charactersAdded: number;
  charactersRemoved: number;
  pastePulse: boolean;
  consumedPasteId: string | null;
};

export function analyzeEditorChange(previousCode: string, nextCode: string) {
  let prefix = 0;
  while (
    prefix < previousCode.length &&
    prefix < nextCode.length &&
    previousCode[prefix] === nextCode[prefix]
  ) prefix += 1;

  let suffix = 0;
  const previousRemaining = previousCode.length - prefix;
  const nextRemaining = nextCode.length - prefix;
  while (
    suffix < previousRemaining &&
    suffix < nextRemaining &&
    previousCode[previousCode.length - 1 - suffix] ===
      nextCode[nextCode.length - 1 - suffix]
  ) suffix += 1;

  return {
    insertedCharacters: Math.max(0, nextCode.length - prefix - suffix),
    removedCharacters: Math.max(0, previousCode.length - prefix - suffix),
  };
}

export function isStarterBaseline(code: string, starterCode: string) {
  const normalized = code.trim();
  return normalized === "" || normalized === starterCode.trim();
}

export function isHighConfidenceFullPaste(features: BehaviourFeatures) {
  return (
    features.initial_full_solution_paste &&
    features.paste_ratio >= 0.9 &&
    features.largest_paste_size >= 100 &&
    features.time_before_first_run > 0 &&
    features.time_before_first_run <= 20 &&
    features.checker_run_count <= 1 &&
    features.edit_ratio_after_paste < 0.05 &&
    features.meaningful_manual_edit_count <= 1
  );
}

export function applyEditorTransaction(
  input: EditorTransactionInput,
): EditorTransactionResult {
  const {
    features,
    previousCode,
    nextCode,
    starterCode,
    nativePaste,
    keyEvents,
    elapsedSeconds,
    millisecondsSinceLastChange,
  } = input;
  const { insertedCharacters, removedCharacters } = analyzeEditorChange(
    previousCode,
    nextCode,
  );
  const baseline = isStarterBaseline(previousCode, starterCode);
  const nativePasteMatches =
    nativePaste !== null &&
    Date.now() - nativePaste.timestamp <= 1500 &&
    Math.abs(nativePaste.expectedNewCodeLength - nextCode.length) <= 4;
  const tooLargeForTyping =
    insertedCharacters >= 40 ||
    (insertedCharacters >= 20 && baseline && elapsedSeconds <= 20);
  const transactionPaste =
    !nativePasteMatches &&
    tooLargeForTyping &&
    keyEvents <= Math.min(2, Math.floor(insertedCharacters / 20));
  const isPaste = nativePasteMatches || transactionPaste;
  const starterClear =
    baseline &&
    previousCode.trim() === starterCode.trim() &&
    nextCode.trim() === "" &&
    insertedCharacters === 0;
  const meaningfulRemoved =
    baseline && (isPaste || starterClear) ? 0 : removedCharacters;
  const pastedCharacters = isPaste
    ? Math.max(insertedCharacters, nativePasteMatches ? nativePaste!.textLength : 0)
    : 0;
  const typedCharacters = isPaste ? 0 : insertedCharacters;
  const changedAfterPaste =
    features.total_characters_pasted > 0 && !isPaste
      ? insertedCharacters + meaningfulRemoved
      : 0;
  const firstAction = features.first_meaningful_action;
  const nextFirstAction =
    firstAction ??
    (starterClear
      ? null
      :
    (isPaste
      ? nativePasteMatches
        ? "paste"
        : "bulk-insert"
      : insertedCharacters > 0
        ? "typing"
        : "deletion"));
  const initialFullSolutionPaste =
    features.initial_full_solution_paste ||
    (firstAction === null &&
      isPaste &&
      pastedCharacters >= 100 &&
      elapsedSeconds <= 20 &&
      baseline &&
      pastedCharacters / Math.max(nextCode.length, 1) >= 0.8 &&
      features.total_characters_typed === 0);
  const totalTyped = features.total_characters_typed + typedCharacters;
  const totalPasted = features.total_characters_pasted + pastedCharacters;
  const totalInserted = totalTyped + totalPasted;
  const afterPaste =
    features.characters_changed_after_paste + changedAfterPaste;
  const manualEdit =
    !starterClear &&
    !isPaste &&
    (insertedCharacters > 0 || meaningfulRemoved > 0) ? 1 : 0;
  const consistencyDrop =
    pastedCharacters >= 250
      ? 0.42
      : pastedCharacters >= 100
        ? 0.26
        : pastedCharacters >= 40
          ? 0.14
          : 0;
  const consistency =
    consistencyDrop > 0
      ? Math.max(0.03, features.code_growth_consistency - consistencyDrop)
      : Math.min(1, features.code_growth_consistency + 0.012);
  const eventType: ActivityEventType = isPaste
    ? pastedCharacters >= 250
      ? "very-large-paste"
      : pastedCharacters >= 100
        ? "large-paste"
        : "paste"
    : removedCharacters > 0 && insertedCharacters > 0
      ? "edited"
      : removedCharacters > 0
        ? "deleted"
        : "typed";

  return {
    features: {
      ...features,
      total_characters_typed: totalTyped,
      total_characters_pasted: totalPasted,
      paste_count: features.paste_count + (isPaste ? 1 : 0),
      largest_paste_size: Math.max(
        features.largest_paste_size,
        pastedCharacters,
      ),
      deletion_count:
        features.deletion_count + (meaningfulRemoved > 0 ? 1 : 0),
      deleted_character_count:
        features.deleted_character_count + meaningfulRemoved,
      number_of_code_changes:
        features.number_of_code_changes + (starterClear ? 0 : 1),
      average_typing_speed:
        totalTyped / Math.max(features.session_duration_seconds, elapsedSeconds, 1),
      paste_ratio: totalPasted / Math.max(totalInserted, 1),
      edit_ratio_after_paste: afterPaste / Math.max(totalPasted, 1),
      code_growth_consistency: consistency,
      final_code_length: nextCode.length,
      large_paste_event_count:
        features.large_paste_event_count +
        (pastedCharacters >= 100 ? 1 : 0),
      burst_typing_event_count:
        features.burst_typing_event_count +
        (!isPaste &&
        typedCharacters >= 12 &&
        millisecondsSinceLastChange < 700
          ? 1
          : 0),
      first_meaningful_action: nextFirstAction,
      initial_bulk_insert_size:
        firstAction === null && isPaste
          ? pastedCharacters
          : features.initial_bulk_insert_size,
      initial_bulk_insert_seconds:
        firstAction === null && isPaste
          ? elapsedSeconds
          : features.initial_bulk_insert_seconds,
      initial_full_solution_paste: initialFullSolutionPaste,
      first_action_was_paste:
        features.first_action_was_paste || (firstAction === null && isPaste),
      meaningful_manual_edit_count:
        features.meaningful_manual_edit_count + manualEdit,
      characters_changed_after_paste: afterPaste,
    },
    eventType,
    source: nativePasteMatches
      ? "clipboard"
      : transactionPaste
        ? "transaction"
        : "keyboard",
    charactersAdded: isPaste ? pastedCharacters : insertedCharacters,
    charactersRemoved: meaningfulRemoved,
    pastePulse: isPaste,
    consumedPasteId: nativePasteMatches ? nativePaste!.id : null,
  };
}
