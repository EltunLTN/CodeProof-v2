export type Difficulty = "Short" | "Medium" | "Long";

export type Task = {
  id: number;
  title: string;
  difficulty: Difficulty;
  points: number;
  description: string;
  signature?: string;
  requirements: string[];
  example: string;
  starterCode: string;
  totalTests: number;
  visibleTests: string[];
};

export type TestResult = {
  name: string;
  passed: boolean;
  visible: boolean;
  expected?: string;
  actual?: string;
  message?: string;
};

export type CheckerResult = {
  task_id: number;
  passed_tests: number;
  failed_tests: number;
  total_tests: number;
  correctness_score: number;
  execution_time_ms: number;
  test_results: TestResult[];
  error: string | null;
  engine?: "python" | "browser-demo";
};

export type BehaviourFeatures = {
  session_duration_seconds: number;
  total_characters_typed: number;
  total_characters_pasted: number;
  paste_count: number;
  largest_paste_size: number;
  deletion_count: number;
  deleted_character_count: number;
  checker_run_count: number;
  focus_loss_count: number;
  number_of_code_changes: number;
  average_typing_speed: number;
  paste_ratio: number;
  edit_ratio_after_paste: number;
  code_growth_consistency: number;
  time_before_first_run: number;
  final_code_length: number;
  large_paste_event_count: number;
  burst_typing_event_count: number;
  first_meaningful_action: "typing" | "paste" | "bulk-insert" | "deletion" | null;
  initial_bulk_insert_size: number;
  initial_bulk_insert_seconds: number;
  initial_full_solution_paste: boolean;
  first_action_was_paste: boolean;
  meaningful_manual_edit_count: number;
  characters_changed_after_paste: number;
};

export type NativePasteSignal = {
  id: string;
  timestamp: number;
  textLength: number;
  previousCodeLength: number;
  expectedNewCodeLength: number;
  taskId: number;
  elapsedSeconds: number;
};

export type ActivityEventType =
  | "task-start"
  | "typed"
  | "edited"
  | "deleted"
  | "paste"
  | "large-paste"
  | "very-large-paste"
  | "checker-run"
  | "error"
  | "passed"
  | "reset";

export type ActivityEvent = {
  id: string;
  type: ActivityEventType;
  timestamp: number;
  charactersAdded: number;
  charactersRemoved: number;
  currentCodeLength: number;
  taskId: number;
  elapsedSeconds: number;
  source: "system" | "keyboard" | "clipboard" | "transaction" | "checker";
};

export type RiskResult = {
  predicted_class: "normal" | "assisted" | "suspicious";
  probabilities: Record<"normal" | "assisted" | "suspicious", number>;
  risk_score: number;
  risk_level: string;
  explanations: string[];
  feature_values: BehaviourFeatures;
};

export type Attempt = {
  id: string;
  taskId: number;
  task: string;
  timestamp: string;
  correctness: number;
  risk: number;
  finalScore: number;
  predictedClass: string;
  recommendation: string;
};

export type TaskProgress = {
  code: string;
  status: "not-started" | "in-progress" | "completed" | "review-recommended";
  correctness: number | null;
  risk: number | null;
  finalScore: number | null;
  checker?: CheckerResult;
  riskResult?: RiskResult;
};
