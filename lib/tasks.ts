import type { Task } from "./types";

export const TASKS: Task[] = [
  {
    id: 1,
    title: "Hello, CodeProof",
    difficulty: "Short",
    points: 10,
    description:
      "Write a Python program that prints the required sentence exactly once.",
    requirements: [
      "Use the print function",
      "Print exactly: CodeProof AI is watching the process.",
      "Include the newline produced by print",
    ],
    example: '$ python solution.py\nCodeProof AI is watching the process.',
    starterCode: "# Write your code here\n",
    totalTests: 2,
    visibleTests: ["Exact output", "Trailing newline"],
  },
  {
    id: 2,
    title: "Even or Odd",
    difficulty: "Short",
    points: 15,
    description:
      "Return a clear label describing whether an integer is divisible by two.",
    signature: "def check_number(number):",
    requirements: [
      'Return "Even" when the number is even',
      'Return "Odd" when the number is odd',
      "Handle zero and negative integers",
    ],
    example: 'check_number(8) → "Even"\ncheck_number(5) → "Odd"',
    starterCode: "def check_number(number):\n    # Write your code here\n    pass\n",
    totalTests: 5,
    visibleTests: ["Positive even", "Positive odd", "Zero"],
  },
  {
    id: 3,
    title: "Count Word Frequency",
    difficulty: "Medium",
    points: 20,
    description:
      "Normalize a sentence and count how many times each whitespace-separated word appears.",
    signature: "def word_frequency(text):",
    requirements: [
      "Convert text to lowercase",
      "Split the text into words",
      "Return a dictionary of word frequencies",
      "Handle empty strings and repeated spaces",
    ],
    example:
      'word_frequency("AI helps AI students")\n→ {"ai": 2, "helps": 1, "students": 1}',
    starterCode: "def word_frequency(text):\n    # Write your code here\n    pass\n",
    totalTests: 5,
    visibleTests: ["Repeated words", "Case normalization", "Empty string"],
  },
  {
    id: 4,
    title: "Student Result Analyzer",
    difficulty: "Long",
    points: 25,
    description:
      "Summarize a list of numeric scores into a compact performance report.",
    signature: "def analyze_scores(scores):",
    requirements: [
      "Return average, minimum, maximum, passed_count and failed_count",
      "Scores of 50 or higher pass",
      "Round the average to two decimal places",
      "Return an appropriate result for an empty list",
      "Support integers and floating-point values",
    ],
    example:
      "analyze_scores([40, 70, 85, 95])\n→ {average: 72.5, minimum: 40, maximum: 95,\n   passed_count: 3, failed_count: 1}",
    starterCode: "def analyze_scores(scores):\n    # Write your code here\n    pass\n",
    totalTests: 6,
    visibleTests: ["Mixed scores", "All passed", "Empty list"],
  },
  {
    id: 5,
    title: "Simple Inventory Manager",
    difficulty: "Long",
    points: 30,
    description:
      "Apply a sequence of stock operations safely and return the updated inventory.",
    signature: "def update_inventory(inventory, operations):",
    requirements: [
      "Add and remove stock",
      "Create unknown items when adding",
      "Never allow stock to become negative",
      "Ignore invalid actions and non-positive quantities",
      "Apply multiple operations in order",
    ],
    example:
      'update_inventory({"laptop": 3},\n  [{"action": "add", "item": "laptop", "quantity": 2}])\n→ {"laptop": 5}',
    starterCode:
      "def update_inventory(inventory, operations):\n    # Write your code here\n    pass\n",
    totalTests: 8,
    visibleTests: ["Add existing item", "Add new item", "Safe removal"],
  },
];

export const CANONICAL_SOLUTIONS: Record<number, string> = {
  1: 'print("CodeProof AI is watching the process.")\n',
  2: 'def check_number(number):\n    return "Even" if number % 2 == 0 else "Odd"\n',
  3: "def word_frequency(text):\n    result = {}\n    for word in text.lower().split():\n        result[word] = result.get(word, 0) + 1\n    return result\n",
  4: "def analyze_scores(scores):\n    if not scores:\n        return {\"average\": 0, \"minimum\": None, \"maximum\": None, \"passed_count\": 0, \"failed_count\": 0}\n    return {\"average\": round(sum(scores) / len(scores), 2), \"minimum\": min(scores), \"maximum\": max(scores), \"passed_count\": sum(s >= 50 for s in scores), \"failed_count\": sum(s < 50 for s in scores)}\n",
  5: "def update_inventory(inventory, operations):\n    result = inventory.copy()\n    for operation in operations:\n        if not isinstance(operation, dict):\n            continue\n        action = operation.get(\"action\")\n        item = operation.get(\"item\")\n        quantity = operation.get(\"quantity\")\n        if not item or not isinstance(quantity, (int, float)) or quantity <= 0:\n            continue\n        if action == \"add\":\n            result[item] = result.get(item, 0) + quantity\n        elif action == \"remove\" and item in result:\n            result[item] = max(0, result[item] - quantity)\n    return result\n",
};
