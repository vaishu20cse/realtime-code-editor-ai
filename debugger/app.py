#!/usr/bin/env python3
"""CodeCollab debug assistant.

Runs with the Python standard library. It performs deterministic static analysis by
default and can optionally enrich results through an OpenAI-compatible endpoint.
"""
from __future__ import annotations

import ast
import json
import os
import re
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

PORT = int(os.getenv("DEBUGGER_PORT", "8001"))
MAX_CODE = 50_000


def issue(line: int, kind: str, message: str, suggestion: str, severity: str = "warning") -> dict[str, Any]:
    return {"line": line, "type": kind, "message": message, "suggestion": suggestion, "severity": severity}


def line_number(code: str, needle: str) -> int:
    for index, value in enumerate(code.splitlines(), 1):
        if needle in value:
            return index
    return 1


def analyze_python(code: str) -> tuple[list[dict], list[str]]:
    issues: list[dict] = []
    optimizations: list[str] = []
    try:
        tree = ast.parse(code)
    except SyntaxError as exc:
        issues.append(issue(exc.lineno or 1, "SyntaxError", exc.msg,
                            "Check punctuation and indentation around this line.", "error"))
        return issues, optimizations

    for node in ast.walk(tree):
        if isinstance(node, ast.ExceptHandler) and node.type is None:
            issues.append(issue(node.lineno, "Broad exception", "A bare except hides unexpected failures.",
                                "Catch a specific exception such as ValueError or OSError."))
        if isinstance(node, ast.FunctionDef):
            for default in node.args.defaults:
                if isinstance(default, (ast.List, ast.Dict, ast.Set)):
                    issues.append(issue(node.lineno, "Mutable default", "Mutable default arguments persist across calls.",
                                        "Use None as the default and create the collection inside the function."))
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in {"eval", "exec"}:
            issues.append(issue(node.lineno, "Unsafe execution", f"{node.func.id} can execute untrusted input.",
                                "Parse explicit data formats or use ast.literal_eval when appropriate.", "error"))
        if isinstance(node, ast.For) and isinstance(node.iter, ast.Call) and isinstance(node.iter.func, ast.Name) and node.iter.func.id == "range":
            if any(isinstance(child, ast.Subscript) for child in ast.walk(node)):
                optimizations.append("When iterating over sequence indexes, consider enumerate() for clearer and safer code.")
        if isinstance(node, ast.ListComp) and len(node.generators) > 2:
            optimizations.append("The nested list comprehension may be easier to maintain as named loops or helper functions.")
    if len(code.splitlines()) > 80:
        optimizations.append("Split this module into smaller functions with one responsibility each.")
    return issues, list(dict.fromkeys(optimizations))


def analyze_cpp(code: str) -> tuple[list[dict], list[str]]:
    issues: list[dict] = []
    optimizations: list[str] = []
    if code.count("{") != code.count("}"):
        issues.append(issue(1, "Unbalanced braces", "Opening and closing brace counts do not match.",
                            "Check each block and add the missing brace.", "error"))
    if "int main" not in code:
        issues.append(issue(1, "Missing entry point", "No main function was found.",
                            "Add int main() as the program entry point.", "error"))
    if "using namespace std;" in code:
        issues.append(issue(line_number(code, "using namespace std;"), "Namespace pollution",
                            "Importing the entire std namespace can create name collisions.",
                            "Prefer qualified names such as std::cout in shared or production code.", "info"))
    if "std::endl" in code or "<< endl" in code:
        optimizations.append("Use '\\n' instead of std::endl when an immediate stream flush is unnecessary.")
    if re.search(r"for\s*\([^;]+;[^;]+\.size\(\)", code):
        optimizations.append("Cache an expensive size expression or use a range-based for loop when possible.")
    for index, line in enumerate(code.splitlines(), 1):
        stripped = line.strip()
        if stripped and re.match(r"(?:cout|std::cout|return\s+\w+|\w+\s*=).+[^;{}:]$", stripped):
            issues.append(issue(index, "Possible missing semicolon", "This statement may require a trailing semicolon.",
                                "Add ';' if this is a complete statement.", "error"))
    return issues, optimizations


def analyze_java(code: str) -> tuple[list[dict], list[str]]:
    issues: list[dict] = []
    optimizations: list[str] = []
    if code.count("{") != code.count("}"):
        issues.append(issue(1, "Unbalanced braces", "Opening and closing brace counts do not match.",
                            "Check class and method blocks for a missing brace.", "error"))
    if not re.search(r"public\s+class\s+Main", code):
        issues.append(issue(1, "Entry class", "The runner expects a public class named Main.",
                            "Rename the entry class to: public class Main.", "error"))
    for match in re.finditer(r"([A-Za-z_$][\w$]*)\s*==\s*\"", code):
        line = code[:match.start()].count("\n") + 1
        issues.append(issue(line, "String comparison", "Java's == compares object references, not String content.",
                            "Use value.equals(\"text\") or Objects.equals(a, b).", "warning"))
    if "new Scanner(System.in)" in code and ".close()" not in code:
        issues.append(issue(line_number(code, "new Scanner"), "Resource handling", "The Scanner is not explicitly closed.",
                            "Use try-with-resources when resource ownership permits it.", "info"))
    if re.search(r"\+\s*=.*(?:for|while)", code, re.DOTALL):
        optimizations.append("For repeated String concatenation in loops, prefer StringBuilder.")
    return issues, optimizations


def stack_trace_insight(stderr: str) -> str:
    if not stderr.strip():
        return ""
    known = {
        "NameError": "A referenced Python name is not defined in the current scope.",
        "TypeError": "An operation received a value of an incompatible type.",
        "IndexError": "A sequence index is outside the available range.",
        "NullPointerException": "Java attempted to use a null reference as an object.",
        "ArrayIndexOutOfBoundsException": "A Java array index exceeded its bounds.",
        "Segmentation fault": "The C++ process accessed invalid memory; inspect pointers, bounds, and object lifetime.",
    }
    for token, explanation in known.items():
        if token in stderr:
            return explanation
    last = next((line.strip() for line in reversed(stderr.splitlines()) if line.strip()), "")
    return f"The last diagnostic is: {last[:220]}" if last else "Review the compiler or runtime diagnostic."


def provider_analysis(language: str, code: str, stderr: str) -> dict | None:
    api_key = os.getenv("AI_API_KEY")
    if not api_key:
        return None
    base = os.getenv("AI_BASE_URL", "https://api.openai.com/v1").rstrip("/")
    model = os.getenv("AI_MODEL", "gpt-4o-mini")
    prompt = (
        "Analyze this code. Return strict JSON with keys summary (string), issues (array of objects with "
        "line,type,message,suggestion,severity), optimizations (string array), explanation (string). "
        f"Language: {language}\nDiagnostics: {stderr[:3000]}\nCode:\n{code[:12000]}"
    )
    request = urllib.request.Request(
        f"{base}/chat/completions",
        data=json.dumps({"model": model, "response_format": {"type": "json_object"},
                         "messages": [{"role": "user", "content": prompt}], "temperature": 0.2}).encode(),
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            payload = json.load(response)
        return json.loads(payload["choices"][0]["message"]["content"])
    except (urllib.error.URLError, KeyError, json.JSONDecodeError, TimeoutError):
        return None


def analyze(payload: dict) -> dict:
    language = payload.get("language", "python")
    code = payload.get("code", "")
    stderr = payload.get("stderr", "")
    if not isinstance(code, str) or not code.strip():
        raise ValueError("code is required")
    if len(code) > MAX_CODE:
        raise ValueError("code exceeds the 50 KB limit")
    if language not in {"python", "cpp", "java"}:
        raise ValueError("unsupported language")

    enriched = provider_analysis(language, code, stderr)
    if enriched:
        enriched.update({"provider": "llm", "language": language})
        return enriched

    issues, optimizations = {
        "python": analyze_python,
        "cpp": analyze_cpp,
        "java": analyze_java,
    }[language](code)
    errors = sum(item["severity"] == "error" for item in issues)
    summary = (f"Found {len(issues)} potential issue{'s' if len(issues) != 1 else ''}, including {errors} error{'s' if errors != 1 else ''}."
               if issues else "No obvious correctness issues found in the static analysis pass.")
    explanation = stack_trace_insight(stderr) or (
        "The program structure looks valid. Run it with representative edge cases and verify the output."
        if not issues else "Start with error-level findings, rerun the code, then address warnings and maintainability notes."
    )
    return {"summary": summary, "issues": issues, "optimizations": optimizations,
            "explanation": explanation, "provider": "local-static-analysis", "language": language}


class Handler(BaseHTTPRequestHandler):
    def send_json(self, status: int, payload: dict) -> None:
        data = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self) -> None:
        if self.path == "/health":
            self.send_json(200, {"status": "ok", "service": "codecollab-debugger",
                                 "mode": "llm" if os.getenv("AI_API_KEY") else "local-static-analysis"})
        else:
            self.send_json(404, {"error": "not found"})

    def do_POST(self) -> None:
        if self.path != "/analyze":
            return self.send_json(404, {"error": "not found"})
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if size > 100_000:
                return self.send_json(413, {"error": "request too large"})
            payload = json.loads(self.rfile.read(size) or b"{}")
            self.send_json(200, analyze(payload))
        except (ValueError, json.JSONDecodeError) as exc:
            self.send_json(400, {"error": str(exc)})
        except Exception as exc:  # Keep service response stable; details stay server-side.
            print(f"analysis error: {exc}")
            self.send_json(500, {"error": "analysis failed"})

    def log_message(self, fmt: str, *args: Any) -> None:
        print(f"debugger: {fmt % args}")


if __name__ == "__main__":
    server = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    print(f"Debug assistant listening on http://0.0.0.0:{PORT}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()
