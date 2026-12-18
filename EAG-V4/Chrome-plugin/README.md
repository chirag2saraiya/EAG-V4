# Page Assistant: Gemini + Ollama

This is a **separate Chrome extension app** beside the original Ollama/OCI version. It reads the active page after the extension is clicked, supports page summaries and questions, streams generated JSON as it arrives, validates every completed response, and retries once with the validation error if the response fails.

The backend offers two comparable models: Google Gemini Flash using your API key, and a local Ollama model. The extension shows which provider is selected. Gemini sends page text and the prompt to Google; Ollama uses the configured Ollama endpoint (local by default). The Gemini API key stays in the Python backend and is never included in extension files.

## What the JSON response contains

```json
{
  "mode": "answer",
  "summary": "",
  "key_points": ["A fact from the page"],
  "answer": "The answer grounded in the page.",
  "evidence": [
    {"quote": "An exact quote copied from the page.", "section": "Release details"}
  ],
  "insufficient_information": false
}
```

The exact schema is in [`schema.json`](schema.json). All fields are required. The backend checks JSON types, summary-versus-answer fields, whether quotes occur in the extracted page text, and the “not enough information” evidence rule. It makes one repair request with the validation error; if that response still fails, it returns an error instead of an unvalidated answer.

## Setup on macOS

1. Open Terminal and go to this `gemini-app` directory.
2. Create and activate a Python environment, then install dependencies:

   ```bash
   cd backend
   python3 -m venv .venv
   source .venv/bin/activate
   python -m pip install -r requirements.txt
   cd ..
   ```

3. Copy the sample environment file and edit it:

   ```bash
   cp .env.example .env
   open -e .env
   ```

   Put your Google AI Studio key after `GEMINI_API_KEY=`. Keep the key only in this `.env` file. Set `GEMINI_BILLING_TIER` to `free` or `paid` according to the key's billing setup (`unknown` leaves the actual cost blank while still reporting the paid-list estimate). The example paid rates are a dated estimate; check the current [Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing) page before using them.

4. Install/start Ollama and download the configured local model if you want the second model:

   ```bash
   ollama pull qwen2.5:7b
   ollama serve
   ```

   If Ollama is already running as a background service, leave it running and skip `ollama serve`.

5. Start the local backend (from the `gemini-app` directory):

   ```bash
   cd backend
   source .venv/bin/activate
   uvicorn app:app --host 127.0.0.1 --port 8766
   ```

6. In Chrome, open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select `gemini-app/extension`. Keep the backend terminal open.
7. Open a page, click the new **Page Assistant (Gemini + Ollama)** extension, choose a model, and select **Summarize** or ask a question.

Port `8766` keeps this copy separate from the existing extension backend on `8765`.

## Run the two-model benchmark

The baseline has five repeatable tasks over a fictional public-style product note, including a missing-information question. It measures task success, backend-validated JSON rate, end-to-end response latency, and estimated cost. The script runs all five tasks on both models and writes `benchmark/results.md` plus per-task `benchmark/results.csv`.

With Gemini configured, Ollama running, and the backend active in one Terminal window, open a second window and run from the `gemini-app` directory:

```bash
source backend/.venv/bin/activate
cd benchmark
python run_benchmark.py
```

Gemini cost is reported for the configured billing tier and also as a paid-list equivalent. Ollama API cost is `$0`; local electricity/hardware costs are outside this measurement. For meaningful comparison, use the same task set and avoid changing its text between runs. A zero Gemini cost only applies when the key is actually on the free tier and within its quota.

## Repository and YouTube deliverables

- Commit this `gemini-app/` directory with the generated `benchmark/results.md` and `benchmark/results.csv` after running the benchmark. Do not commit `.env` or an API key.
- Record a short demo using the outline in [`DEMO.md`](DEMO.md), upload it to YouTube, then add the video URL to your assignment submission or repository README.
- If this folder is inside your Git clone, typical repository commands are:

  ```bash
  git status
  git add Chrome-plugin
  git commit -m "Add Gemini streaming page assistant"
  git push
  ```

  Run these commands from the `EAG-V4` repository root. Adjust the `git add` path if you place this folder elsewhere. This workspace copy has no `.git` directory or remote configured, so changes prepared here are not automatically pushed to your remote repository.

## Notes

- The original app remains in its existing folders. This version uses its own extension manifest and backend port.
- Page extraction uses visible DOM text and truncates at 80,000 characters; pages with collapsed content, frames, or custom widgets may be incomplete.
- Do not send internal/restricted pages to Google Gemini unless your company policy allows that service for the page's data classification. Google's current pricing documentation says Free-tier content may be used to improve products; the extension displays this notice before submission.
- The Gemini 3.8 Flash model ID and sample pricing reflect the current official docs when this prototype was prepared; model availability and pricing can change. Update `.env` if your API key does not have access to that model.
