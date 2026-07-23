from __future__ import annotations

import unittest

from backend.checker import check_submission
from backend.ml_model import CLASSES, FEATURES, generate_synthetic_data, predict, train_model
from backend.scoring import explain, final_score, is_high_confidence_full_paste, risk_level
from backend.tasks import CORRECT_SOLUTIONS


class CheckerTests(unittest.TestCase):
    def test_correct_solution_for_every_task(self):
        for task_id, code in CORRECT_SOLUTIONS.items():
            with self.subTest(task_id=task_id):
                result = check_submission(task_id, code)
                self.assertIsNone(result["error"])
                self.assertEqual(result["correctness_score"], 100.0)
                self.assertEqual(result["passed_tests"], result["total_tests"])

    def test_wrong_solution_for_every_task(self):
        wrong = {
            1: 'print("Hello")\n',
            2: 'def check_number(number):\n    return "Even"\n',
            3: "def word_frequency(text):\n    return {}\n",
            4: "def analyze_scores(scores):\n    return {}\n",
            5: "def update_inventory(inventory, operations):\n    return inventory\n",
        }
        for task_id, code in wrong.items():
            with self.subTest(task_id=task_id):
                result = check_submission(task_id, code)
                self.assertLess(result["correctness_score"], 100.0)

    def test_syntax_error(self):
        result = check_submission(2, "def check_number(:\n    pass")
        self.assertIn("Syntax error", result["error"])

    def test_runtime_error(self):
        result = check_submission(2, "def check_number(number):\n    return 1 / 0\n")
        self.assertEqual(result["correctness_score"], 0)
        self.assertTrue(any("ZeroDivisionError" in item["message"] for item in result["test_results"]))

    def test_timeout(self):
        result = check_submission(1, "while True:\n    pass\n", timeout_seconds=0.25)
        self.assertIn("Timeout error", result["error"])

    def test_unsafe_import(self):
        result = check_submission(1, "import os\nprint('x')\n")
        self.assertIn("Unsafe code rejected", result["error"])

    def test_filesystem_access(self):
        result = check_submission(1, "open('secret.txt').read()\n")
        self.assertIn("Unsafe code rejected", result["error"])

    def test_empty_code(self):
        result = check_submission(1, "")
        self.assertIn("Add Python code", result["error"])


class ScoringTests(unittest.TestCase):
    def test_final_score_examples(self):
        self.assertAlmostEqual(final_score(100, 10)["final_score"], 96.5)
        self.assertAlmostEqual(final_score(100, 50)["final_score"], 82.5)
        self.assertAlmostEqual(final_score(100, 90)["final_score"], 68.5)
        self.assertAlmostEqual(final_score(70, 90)["final_score"], 47.95)

    def test_risk_level_mapping(self):
        self.assertEqual(risk_level(0), "Low Risk")
        self.assertEqual(risk_level(30), "Moderate Risk")
        self.assertEqual(risk_level(60), "High Risk")
        self.assertEqual(risk_level(80), "Very High Risk")

    def test_explanation_generation(self):
        reasons = explain({
            "paste_ratio": 0.94,
            "total_characters_pasted": 780,
            "largest_paste_size": 780,
            "time_before_first_run": 12,
            "edit_ratio_after_paste": 0.02,
            "checker_run_count": 1,
        })
        self.assertGreaterEqual(len(reasons), 3)
        self.assertTrue(any("94%" in reason for reason in reasons))

    def test_high_confidence_full_paste_rule_is_narrow(self):
        evidence = {
            "initial_full_solution_paste": True,
            "paste_ratio": 1,
            "largest_paste_size": 420,
            "time_before_first_run": 8,
            "checker_run_count": 1,
            "edit_ratio_after_paste": 0,
            "meaningful_manual_edit_count": 0,
        }
        self.assertTrue(is_high_confidence_full_paste(evidence))
        evidence["time_before_first_run"] = 31
        self.assertFalse(is_high_confidence_full_paste(evidence))


class ModelTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        train_model(force=True)

    def test_synthetic_data_schema(self):
        x, y = generate_synthetic_data()
        self.assertEqual(x.shape, (1000, len(FEATURES)))
        self.assertEqual(set(y), set(CLASSES))

    def test_prediction_schema_and_scenarios(self):
        normal = {
            "session_duration_seconds": 720, "total_characters_typed": 612,
            "total_characters_pasted": 26, "paste_count": 1, "largest_paste_size": 26,
            "deletion_count": 34, "deleted_character_count": 148, "checker_run_count": 7,
            "focus_loss_count": 2, "number_of_code_changes": 94, "average_typing_speed": .85,
            "paste_ratio": .04, "edit_ratio_after_paste": 2.1, "code_growth_consistency": .91,
            "time_before_first_run": 236, "final_code_length": 490,
            "large_paste_event_count": 0, "burst_typing_event_count": 3,
        }
        suspicious = {
            "session_duration_seconds": 35, "total_characters_typed": 50,
            "total_characters_pasted": 780, "paste_count": 1, "largest_paste_size": 780,
            "deletion_count": 1, "deleted_character_count": 7, "checker_run_count": 1,
            "focus_loss_count": 1, "number_of_code_changes": 4, "average_typing_speed": 1.42,
            "paste_ratio": .94, "edit_ratio_after_paste": .02, "code_growth_consistency": .08,
            "time_before_first_run": 12, "final_code_length": 823,
            "large_paste_event_count": 1, "burst_typing_event_count": 1,
        }
        normal_result = predict(normal)
        suspicious_result = predict(suspicious)
        self.assertEqual(set(normal_result["probabilities"]), set(CLASSES))
        self.assertLess(normal_result["risk_score"], suspicious_result["risk_score"])
        self.assertLess(normal_result["risk_score"], 30)
        self.assertGreater(suspicious_result["risk_score"], 70)

    def test_immediate_full_solution_paste_is_overridden_to_100(self):
        result = predict({
            "initial_full_solution_paste": True,
            "paste_ratio": 1,
            "largest_paste_size": 410,
            "time_before_first_run": 7,
            "checker_run_count": 1,
            "edit_ratio_after_paste": 0,
            "meaningful_manual_edit_count": 0,
        })
        self.assertEqual(result["risk_score"], 100)
        self.assertEqual(result["predicted_class"], "suspicious")
        self.assertEqual(result["probabilities"]["suspicious"], 1)


if __name__ == "__main__":
    unittest.main()
