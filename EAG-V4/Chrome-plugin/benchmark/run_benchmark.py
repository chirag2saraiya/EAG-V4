from __future__ import annotations

import asyncio
import csv
import json
import re
import statistics
import time
from pathlib import Path
from typing import Any

import httpx


ROOT = Path(__file__).resolve().parents[1]
TASKS_PATH = Path(__file__).with_name("tasks.json")
RESULTS_CSV = Path(__file__).with_name("results.csv")
RESULTS_MD = Path(__file__).with_name("results.md")
API_ROOT = "http://127.0.0.1:8766"


def normalized(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip().casefold()


async def run_one(client: httpx.AsyncClient, page: dict[str, Any], task: dict[str, Any], provider: str) -> dict[str, Any]:
    started = time.perf_counter()
    request = {
        "provider": provider,
        "mode": task["mode"],
        "title": page["page_title"],
        "url": page["page_url"],
        "page_text": page["page_text"],
        "question": task["question"],
    }
    result: dict[str, Any] = {
        "provider": provider,
        "task_id": task["id"],
        "success": False,
        "valid_json": False,
        "latency_ms": None,
        "cost_usd_estimate": None,
        "paid_list_cost_usd_estimate": None,
        "error": "",
    }
    try:
        async with client.stream("POST", f"{API_ROOT}/api/stream", json=request, timeout=240) as response:
            response.raise_for_status()
            event_name = ""
            data_lines: list[str] = []
            async for line in response.aiter_lines():
                if line.startswith("event:"):
                    event_name = line[6:].strip()
                elif line.startswith("data:"):
                    data_lines.append(line[5:].strip())
                elif not line and data_lines:
                    payload = json.loads("\n".join(data_lines))
                    if event_name == "final":
                        result["valid_json"] = bool(payload["metrics"]["valid_json"])
                        result["latency_ms"] = payload["metrics"]["latency_ms"]
                        result["cost_usd_estimate"] = payload["metrics"]["cost_usd_estimate"]
                        result["paid_list_cost_usd_estimate"] = payload["metrics"]["paid_list_cost_usd_estimate"]
                        parsed = payload["result"]
                        rendered = normalized(json.dumps(parsed, ensure_ascii=False))
                        terms_match = all(normalized(term) in rendered for term in task.get("expected_terms", []))
                        insuff_match = parsed["insufficient_information"] == task.get("expected_insufficient_information", False)
                        result["success"] = result["valid_json"] and terms_match and insuff_match
                    elif event_name == "error":
                        result["error"] = payload.get("message", "Request failed")
                    event_name = ""
                    data_lines = []
    except Exception as exc:
        result["error"] = str(exc)
    if result["latency_ms"] is None:
        result["latency_ms"] = round((time.perf_counter() - started) * 1000)
    return result


def percent(part: int, total: int) -> str:
    return f"{100 * part / total:.0f}%" if total else "—"


def write_results(rows: list[dict[str, Any]], providers: list[str], task_count: int) -> None:
    fields = [
        "provider", "model", "task_id", "success", "valid_json", "latency_ms",
        "cost_usd_estimate", "paid_list_cost_usd_estimate", "error",
    ]
    with RESULTS_CSV.open("w", newline="", encoding="utf-8") as stream:
        writer = csv.DictWriter(stream, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)

    lines = [
        "# Baseline benchmark results",
        "",
        "Synthetic page and task set in `tasks.json`; five requests per model. `Success` means the validated JSON passed the task's expected-fact check. `Valid JSON` means the backend accepted the schema and evidence. Gemini cost follows `GEMINI_BILLING_TIER`; the paid-list equivalent is also recorded. Ollama has no per-token API charge; local hardware/electricity are excluded.",
        "",
        "Run with `python ../benchmark/run_benchmark.py` from an active backend environment. The script overwrites this table and `results.csv`.",
        "",
        "| Model | Tasks | Success | Valid JSON | Average latency | Cost (configured tier) | Paid-list equivalent |",
        "|---|---:|---:|---:|---:|---:|---:|",
    ]
    for provider in providers:
        subset = [row for row in rows if row["provider"] == provider]
        successes = sum(bool(row["success"]) for row in subset)
        valid = sum(bool(row["valid_json"]) for row in subset)
        latencies = [int(row["latency_ms"]) for row in subset if row["latency_ms"] is not None]
        costs = [row["cost_usd_estimate"] for row in subset if row["cost_usd_estimate"] is not None]
        paid = [row["paid_list_cost_usd_estimate"] for row in subset if row["paid_list_cost_usd_estimate"] is not None]
        model_label = "Gemini Flash" if provider == "gemini" else "Ollama local"
        configured_cost = f"${sum(costs):.6f}" if len(costs) == len(subset) else "unknown"
        paid_cost = f"${sum(paid):.6f}" if len(paid) == len(subset) else "unknown"
        lines.append(
            f"| {model_label} | {len(subset)}/{task_count} | {percent(successes, len(subset))} "
            f"| {percent(valid, len(subset))} | {round(statistics.mean(latencies)) if latencies else '—'} ms "
            f"| {configured_cost} | {paid_cost} |"
        )
    lines.extend(["", "Per-task detail: see [`results.csv`](results.csv)."])
    RESULTS_MD.write_text("\n".join(lines) + "\n", encoding="utf-8")


async def main() -> None:
    page = json.loads(TASKS_PATH.read_text(encoding="utf-8"))
    rows: list[dict[str, Any]] = []
    async with httpx.AsyncClient() as client:
        health = await client.get(f"{API_ROOT}/api/config", timeout=5)
        health.raise_for_status()
        config = health.json()
        available = {provider["id"]: provider["available"] for provider in config["providers"]}
        providers = [provider for provider in ("gemini", "ollama") if available.get(provider)]
        if len(providers) != 2:
            raise SystemExit("Both Gemini and Ollama must be configured and available to compare two models. Check GEMINI_API_KEY and Ollama, then restart the backend.")
        model_by_id = {provider["id"]: provider["model"] for provider in config["providers"]}
        for provider in providers:
            print(f"Running {model_by_id[provider]} on {len(page['tasks'])} baseline tasks…")
            for task in page["tasks"]:
                row = await run_one(client, page, task, provider)
                row["model"] = model_by_id[provider]
                rows.append(row)
                print(f"  {task['id']}: {'PASS' if row['success'] else 'FAIL'} ({row['latency_ms']} ms)")
    write_results(rows, providers, len(page["tasks"]))
    print(f"Saved {RESULTS_CSV} and {RESULTS_MD}")


if __name__ == "__main__":
    asyncio.run(main())
