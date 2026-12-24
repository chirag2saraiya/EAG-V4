# Agentic Travel Planner

A small learning app that shows the difference between asking an LLM a question and giving an LLM tools it can use.

## What it does

Type a trip request into one text box. Gemini can call these four Python tools:

| Tool | What it does |
| --- | --- |
| `find_itinerary_guides` | Searches Google results for travel itinerary blogs and guide pages. |
| `search_flights` | Searches flight offers for the exact dates. |
| `search_hotels` | Searches for 4-star and 5-star hotel options. |
| `calculate_trip_budget` | Adds flight cost and hotel nightly price times nights using normal Python arithmetic. |

The guide tool searches Google and reads up to two public guide pages. The flight, hotel, and guide tools use SerpApi. The calculator does not need an API. Gemini chooses which tools to call.

## How the agent loop works

1. The app sends your request and the tool descriptions to Gemini.
2. Gemini may request a tool. Python runs it and sends the result back to Gemini.
3. The app sends Gemini the full conversation so far: request, model tool call, and tool result.
4. Gemini can request another tool. The loop ends when Gemini writes the final answer.
5. The page displays each tool call and result. The same activity is saved in `logs/run_<id>.md`.

The activity log shows the agent's visible actions and results. It does not show private model reasoning.

## API keys

You need Python 3.10 or newer, a Gemini API key, and a SerpApi API key. The calculator does not need a key.

Copy `.env.example` to `.env` and fill in the keys. The `.env` file is ignored by Git.

## Run it on your Mac

From this folder:

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
cd ..
cp .env.example .env
```

Open `.env` in a text editor, add your keys, then start the app:

```bash
cd backend
uvicorn app:app --host 127.0.0.1 --port 8770
```

Open <http://127.0.0.1:8770> in Chrome. Stop the server with `Control-C` in Terminal.

## Example request

> Plan 4 days in Jaipur for 2 adults. We will travel from Mumbai, 10–14 April 2027. We like history and local food. Find flights and 4-star or 5-star hotels.

Use dates with the year and mention the origin city or airport for flight searches. The first version searches exact dates only. Search results and prices can change before booking.

## Assignment logs

Run the app with your own keys and submit the generated `logs/run_<id>.md` file. Each log includes the user request, model turns, tool calls, tool results, and final answer. No real run log is included until you complete a live run, so the repository does not pretend sample search results are real.
