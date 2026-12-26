import type { Language } from '../runner/languages.js';

// The code an exam editor opens with. Copied from frontend/src/data/languages.ts so that the typing
// check does not take a template for pasted code (frontend/examCatalog.test.tsx compares the two).
export const STARTERS: Record<Language, string> = {
  cpp: "#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n    // Viết lời giải ở đây\n\n    return 0;\n}",
  c: "#include <stdio.h>\n#include <stdlib.h>\n#include <string.h>\n\nint main(void) {\n    // Viết lời giải ở đây\n\n    return 0;\n}",
  python: "import sys\n\n\ndef main():\n    data = sys.stdin.read().split()\n    # Viết lời giải ở đây\n\n\nmain()\n",
  java: "import java.io.*;\nimport java.util.*;\n\npublic class Main {\n    public static void main(String[] args) throws IOException {\n        BufferedReader br = new BufferedReader(new InputStreamReader(System.in));\n        StreamTokenizer in = new StreamTokenizer(br);\n        // Viết lời giải ở đây (in.nextToken(); int x = (int) in.nval;)\n\n    }\n}\n",
  javascript: "const data = require('fs').readFileSync(0, 'utf8').split(/\\s+/).filter(Boolean);\nlet pos = 0;\nconst next = () => data[pos++];\n\n// Viết lời giải ở đây\n",
};
