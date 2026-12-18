# Baseline benchmark results

Synthetic page and task set in `tasks.json`; five requests per model. `Success` means the validated JSON passed the task's expected-fact check. `Valid JSON` means the backend accepted the schema and evidence. Gemini cost follows `GEMINI_BILLING_TIER`; the paid-list equivalent is also recorded. Ollama has no per-token API charge; local hardware/electricity are excluded.

Run with `python ../benchmark/run_benchmark.py` from an active backend environment. The script overwrites this table and `results.csv`.

| Model | Tasks | Success | Valid JSON | Average latency | Cost (configured tier) | Paid-list equivalent |
|---|---:|---:|---:|---:|---:|---:|
| Gemini Flash | 5/5 | 80% | 80% | 62551 ms | unknown | unknown |
| Ollama local | 5/5 | 80% | 80% | 3829 ms | unknown | unknown |

Per-task detail: see [`results.csv`](results.csv).
