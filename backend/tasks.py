"""Canonical task metadata and checker cases.

Correct solutions stay on the backend and are used only by automated tests.
"""

TASKS = [
    {
        "id": 1,
        "title": "Hello, CodeProof",
        "difficulty": "Short",
        "points": 10,
        "total_tests": 2,
        "expected_function": None,
    },
    {
        "id": 2,
        "title": "Even or Odd",
        "difficulty": "Short",
        "points": 15,
        "total_tests": 5,
        "expected_function": "check_number",
    },
    {
        "id": 3,
        "title": "Count Word Frequency",
        "difficulty": "Medium",
        "points": 20,
        "total_tests": 5,
        "expected_function": "word_frequency",
    },
    {
        "id": 4,
        "title": "Student Result Analyzer",
        "difficulty": "Long",
        "points": 25,
        "total_tests": 6,
        "expected_function": "analyze_scores",
    },
    {
        "id": 5,
        "title": "Simple Inventory Manager",
        "difficulty": "Long",
        "points": 30,
        "total_tests": 8,
        "expected_function": "update_inventory",
    },
]

TEST_CASES = {
    2: [
        ("Positive even", (8,), "Even", True),
        ("Positive odd", (5,), "Odd", True),
        ("Zero", (0,), "Even", True),
        ("Negative even", (-12,), "Even", False),
        ("Negative odd", (-7,), "Odd", False),
    ],
    3: [
        ("Repeated words", ("AI helps AI students",), {"ai": 2, "helps": 1, "students": 1}, True),
        ("Case normalization", ("Code code CODE",), {"code": 3}, True),
        ("Single word", ("proof",), {"proof": 1}, False),
        ("Empty string", ("",), {}, True),
        ("Multiple spaces", ("ai   helps  ai",), {"ai": 2, "helps": 1}, False),
    ],
    4: [
        ("Mixed scores", ([40, 70, 85, 95],), {"average": 72.5, "minimum": 40, "maximum": 95, "passed_count": 3, "failed_count": 1}, True),
        ("All passed", ([50, 76, 100],), {"average": 75.33, "minimum": 50, "maximum": 100, "passed_count": 3, "failed_count": 0}, True),
        ("All failed", ([5, 20, 49],), {"average": 24.67, "minimum": 5, "maximum": 49, "passed_count": 0, "failed_count": 3}, False),
        ("One element", ([88],), {"average": 88.0, "minimum": 88, "maximum": 88, "passed_count": 1, "failed_count": 0}, False),
        ("Empty list", ([],), {"average": 0, "minimum": None, "maximum": None, "passed_count": 0, "failed_count": 0}, True),
        ("Floating-point scores", ([49.5, 50.5, 75.25],), {"average": 58.42, "minimum": 49.5, "maximum": 75.25, "passed_count": 2, "failed_count": 1}, False),
    ],
    5: [
        ("Add existing item", ({"laptop": 3}, [{"action": "add", "item": "laptop", "quantity": 2}]), {"laptop": 5}, True),
        ("Add new item", ({}, [{"action": "add", "item": "mouse", "quantity": 4}]), {"mouse": 4}, True),
        ("Remove valid quantity", ({"mouse": 10}, [{"action": "remove", "item": "mouse", "quantity": 4}]), {"mouse": 6}, True),
        ("Remove more than available", ({"mouse": 3}, [{"action": "remove", "item": "mouse", "quantity": 8}]), {"mouse": 0}, False),
        ("Invalid action", ({"mouse": 3}, [{"action": "rename", "item": "mouse", "quantity": 2}]), {"mouse": 3}, False),
        ("Zero quantity", ({"mouse": 3}, [{"action": "add", "item": "mouse", "quantity": 0}]), {"mouse": 3}, False),
        ("Negative quantity", ({"mouse": 3}, [{"action": "remove", "item": "mouse", "quantity": -2}]), {"mouse": 3}, False),
        ("Multiple operations", ({"laptop": 3, "mouse": 10}, [{"action": "add", "item": "laptop", "quantity": 2}, {"action": "remove", "item": "mouse", "quantity": 4}, {"action": "add", "item": "keyboard", "quantity": 1}]), {"laptop": 5, "mouse": 6, "keyboard": 1}, False),
    ],
}

CORRECT_SOLUTIONS = {
    1: 'print("CodeProof AI is watching the process.")\n',
    2: 'def check_number(number):\n    return "Even" if number % 2 == 0 else "Odd"\n',
    3: "def word_frequency(text):\n    result = {}\n    for word in text.lower().split():\n        result[word] = result.get(word, 0) + 1\n    return result\n",
    4: 'def analyze_scores(scores):\n    if not scores:\n        return {"average": 0, "minimum": None, "maximum": None, "passed_count": 0, "failed_count": 0}\n    return {"average": round(sum(scores) / len(scores), 2), "minimum": min(scores), "maximum": max(scores), "passed_count": sum(s >= 50 for s in scores), "failed_count": sum(s < 50 for s in scores)}\n',
    5: 'def update_inventory(inventory, operations):\n    result = inventory.copy()\n    for op in operations:\n        if not isinstance(op, dict):\n            continue\n        action, item, quantity = op.get("action"), op.get("item"), op.get("quantity")\n        if not item or not isinstance(quantity, (int, float)) or quantity <= 0:\n            continue\n        if action == "add":\n            result[item] = result.get(item, 0) + quantity\n        elif action == "remove" and item in result:\n            result[item] = max(0, result[item] - quantity)\n    return result\n',
}
