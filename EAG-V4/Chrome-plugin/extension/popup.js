const API_ROOT = "http://127.0.0.1:8766";
const MAX_PAGE_CHARS = 80000;

const questionBox = document.querySelector("#question");
const pageTitle = document.querySelector("#page-title");
const statusLine = document.querySelector("#status");
const answerBox = document.querySelector("#answer");
const streamingBox = document.querySelector("#streaming");
const providerSelect = document.querySelector("#provider");
const privacyNote = document.querySelector("#privacy-note");
const summarizeButton = document.querySelector("#summarize");
const askButton = document.querySelector("#ask");

let currentPage = null;

function setBusy(busy) {
  summarizeButton.disabled = busy;
  askButton.disabled = busy;
}

function updatePrivacyNote() {
  if (providerSelect.value === "gemini") {
    privacyNote.textContent = "Gemini sends this page text and your prompt to Google. Free-tier content may be used to improve Google products. Use only pages approved for this service.";
    privacyNote.classList.remove("local");
  } else {
    privacyNote.textContent = "Ollama sends page text to the Ollama server configured on your machine (local by default).";
    privacyNote.classList.add("local");
  }
}

async function readCurrentPage() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab?.id) throw new Error("Could not find the active tab.");
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => {
      const main = document.querySelector("main, [role='main'], article") || document.body;
      const copy = main.cloneNode(true);
      copy.querySelectorAll("script, style, noscript, svg, nav, footer, form, [aria-hidden='true']").forEach((node) => node.remove());
      return { title: document.title || location.hostname, url: location.href, text: (copy.innerText || copy.textContent || "").trim() };
    }
  });
  const text = (result?.text || "").slice(0, MAX_PAGE_CHARS);
  if (text.length < 40) throw new Error("I couldn’t find enough readable text on this page. Try expanding the page content and reopen the extension.");
  return { title: result.title, url: result.url, text };
}

function renderResult(result, provider, model, metrics) {
  answerBox.replaceChildren();
  const heading = document.createElement("h2");
  heading.textContent = result.mode === "summary" ? "Summary" : "Answer";
  answerBox.append(heading);
  const mainText = document.createElement("p");
  mainText.textContent = result.mode === "summary" ? result.summary : result.answer;
  answerBox.append(mainText);

  if (result.key_points.length) {
    const subheading = document.createElement("h3");
    subheading.textContent = "Key points";
    const list = document.createElement("ul");
    for (const point of result.key_points) {
      const item = document.createElement("li");
      item.textContent = point;
      list.append(item);
    }
    answerBox.append(subheading, list);
  }

  if (result.evidence.length) {
    const subheading = document.createElement("h3");
    subheading.textContent = "Page evidence";
    answerBox.append(subheading);
    for (const evidence of result.evidence) {
      const quote = document.createElement("p");
      quote.className = "evidence";
      quote.textContent = `“${evidence.quote}”${evidence.section ? ` — ${evidence.section}` : ""}`;
      answerBox.append(quote);
    }
  }

  if (result.insufficient_information) {
    const note = document.createElement("p");
    note.textContent = "The page does not contain enough information to answer this fully.";
    answerBox.append(note);
  }
  answerBox.hidden = false;
  const cost = metrics.cost_usd_estimate == null ? "cost unknown" : `estimated API cost $${metrics.cost_usd_estimate.toFixed(6)}`;
  statusLine.textContent = `${provider} · ${model} · ${metrics.latency_ms} ms · ${cost} · JSON validated`;
}

function parseSseBlock(block) {
  let event = "message";
  const data = [];
  for (const line of block.split("\n")) {
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) data.push(line.slice(5).trim());
  }
  if (!data.length) return null;
  return { event, payload: JSON.parse(data.join("\n")) };
}

async function runAssistant(mode) {
  if (!currentPage) throw new Error("Page content is not available.");
  const question = questionBox.value.trim();
  if (!question) throw new Error("Enter a question or request a summary.");
  setBusy(true);
  answerBox.hidden = true;
  streamingBox.hidden = false;
  streamingBox.textContent = "";
  statusLine.textContent = "Starting model…";
  let finalReceived = false;

  try {
    const response = await fetch(`${API_ROOT}/api/stream`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        provider: providerSelect.value,
        mode,
        title: currentPage.title,
        url: currentPage.url,
        page_text: currentPage.text,
        question
      })
    });
    if (!response.ok || !response.body) {
      const detail = await response.text();
      throw new Error(detail || `Assistant request failed (${response.status}).`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
      buffer = buffer.replace(/\r\n/g, "\n");
      let boundary;
      while ((boundary = buffer.indexOf("\n\n")) >= 0) {
        const block = buffer.slice(0, boundary).replaceAll("\r", "");
        buffer = buffer.slice(boundary + 2);
        if (!block.trim()) continue;
        const message = parseSseBlock(block);
        if (!message) continue;
        if (message.event === "delta") {
          streamingBox.textContent += message.payload.text || "";
          statusLine.textContent = `Streaming ${providerSelect.value} response…`;
        } else if (message.event === "retry") {
          streamingBox.textContent = "";
          statusLine.textContent = `JSON validation failed; retrying once…`;
        } else if (message.event === "final") {
          finalReceived = true;
          streamingBox.hidden = true;
          renderResult(message.payload.result, message.payload.provider, message.payload.model, message.payload.metrics);
        } else if (message.event === "error") {
          throw new Error(message.payload.message || "Model request failed.");
        }
      }
      if (done) break;
    }
    if (!finalReceived) throw new Error("The stream ended before a validated result arrived.");
  } catch (error) {
    streamingBox.hidden = true;
    statusLine.textContent = error.message || "Could not reach the assistant.";
  } finally {
    setBusy(false);
  }
}

providerSelect.addEventListener("change", updatePrivacyNote);
summarizeButton.addEventListener("click", () => {
  questionBox.value = "Summarize this page. Include the key points and important version numbers.";
  runAssistant("summary");
});
askButton.addEventListener("click", () => runAssistant("answer"));

(async () => {
  updatePrivacyNote();
  try {
    const configResponse = await fetch(`${API_ROOT}/api/config`);
    if (!configResponse.ok) throw new Error("Backend is not available.");
    const config = await configResponse.json();
    for (const provider of config.providers) {
      const option = providerSelect.querySelector(`option[value='${provider.id}']`);
      if (option) {
        option.disabled = !provider.available;
        if (provider.available) option.textContent = `${provider.name} · ${provider.model}`;
      }
    }
    if (providerSelect.selectedOptions[0]?.disabled) {
      const availableOption = [...providerSelect.options].find((option) => !option.disabled);
      if (availableOption) providerSelect.value = availableOption.value;
      else statusLine.textContent = "No configured model is reachable. Add a Gemini API key or start Ollama.";
    }
    updatePrivacyNote();
  } catch {
    statusLine.textContent = "Start the local Gemini app backend at 127.0.0.1:8766, then reopen this extension.";
  }
  try {
    currentPage = await readCurrentPage();
    pageTitle.textContent = currentPage.title;
    if (statusLine.textContent.startsWith("Connecting")) statusLine.textContent = `${currentPage.text.length.toLocaleString()} characters ready.`;
  } catch (error) {
    pageTitle.textContent = "Current page unavailable";
    statusLine.textContent = error.message || "Could not read this page.";
    setBusy(true);
  }
})();
