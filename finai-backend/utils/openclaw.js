const NVIDIA_BASE = "https://integrate.api.nvidia.com/v1";
const API_KEY = process.env.NVIDIA_API_KEY;
const MODEL = process.env.NEMOTRON_MODEL ?? "nvidia/llama-3_3-nemotron-super-49b-v1_5";

export async function nemotron(messages, opts = {}) {
  const res = await fetch(`${NVIDIA_BASE}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${API_KEY}`,
    },
    body: JSON.stringify({
      model: MODEL,
      messages,
      temperature: opts.temperature ?? 0.2,
      max_tokens: opts.max_tokens ?? 1024,
      stream: false,
      response_format: opts.json ? { type: "json_object" } : undefined,
    }),
  });
  if (!res.ok) throw new Error(`Nemotron ${res.status}: ${await res.text()}`);
  const content = (await res.json()).choices?.[0]?.message?.content ?? "";
  if (opts.json) {
    try { return JSON.parse(content); }
    catch { return JSON.parse(content.replace(/```json\n?|```/g, "").trim()); }
  }
  return content;
}

export async function nemotronStream(messages, onChunk, opts = {}) {
  const res = await fetch(`${NVIDIA_BASE}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${API_KEY}`,
    },
    body: JSON.stringify({
      model: MODEL,
      messages,
      temperature: opts.temperature ?? 0.3,
      max_tokens: opts.max_tokens ?? 512,
      stream: true,
    }),
  });
  if (!res.ok) throw new Error(`Nemotron stream ${res.status}: ${await res.text()}`);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let full = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const lines = decoder.decode(value).split("\n").filter(l => l.startsWith("data: "));
    for (const line of lines) {
      const raw = line.slice(6);
      if (raw === "[DONE]") continue;
      try {
        const delta = JSON.parse(raw).choices?.[0]?.delta?.content ?? "";
        if (delta) { full += delta; onChunk(delta, full); }
      } catch {}
    }
  }
  return full;
}

export async function nemotronJSON(systemPrompt, userPrompt, opts = {}) {
  return nemotron(
    [
      { role: "system", content: systemPrompt + "\n\nRespond ONLY with valid JSON. No markdown fences." },
      { role: "user", content: userPrompt },
    ],
    { ...opts, json: true }
  );
}
