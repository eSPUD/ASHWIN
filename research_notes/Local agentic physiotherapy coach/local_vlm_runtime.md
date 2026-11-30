# Local VLMs and Runtimes for ASHWIN (MacBook Pro M2 Pro, 16 GB), late 2026

Note on sources: besides web sources, this file includes **first-hand measurements taken on the target machine during this session** (Apple M2 Pro, 16 GB / 17,179,869,184 bytes, Ollama 0.40.17, models `gemma4:12b` and `qwen3.5:4b`, both nvfp4). They are labeled **[Local test, 2026-11-29]**. The test image was a 512 px JPEG made from the macOS "Mac Blue" wallpaper, an abstract image with no person in it. The prompt held a fake evidence row (`knee_flexion measured=82deg limit=90deg pass=true err=5deg`). Settings were `temperature 0` and `num_ctx 8192`. Scripts and outputs are from a local benchmark (not included).

## Key Question A: Which (runtime, model) pair is the best default for this machine, and which is the fallback?

### Takeaway
**Default: Ollama + `qwen3.5:4b` with `think:false`.** In our local test a warm call with a 512 px image and a JSON schema took about 2 s (around 43 tok/s), which leaves room for 2–4 keyframes inside a 5–10 s budget. The model card also reports strong spatial, counting and video scores. **Fallback / "second opinion": Ollama + `gemma4:12b`** for harder visual checks (compensation, unsafe setup), the audio modality, or Google-ecosystem tool calling. It runs at roughly 12 tok/s in our test and about 25 tok/s in community MLX benchmarks, and it showed a structured-output whitespace runaway bug. Do not keep both models loaded at once on 16 GB. If Ollama fails entirely, use llama.cpp `llama-server` or `mlx_vlm.server` (both OpenAI-compatible). In-browser WebGPU VLMs are a last-resort offline demo, not the default.

### Cited Findings
- [Local test, 2026-11-29] `ollama show` reports: `gemma4:12b` has architecture `gemma4_unified`, 12.4B params, 262,144 context, nvfp4. Capabilities are completion, vision, audio, tools, thinking (levels false/true, default true), with defaults temperature 1, top_k 64, top_p 0.95. `qwen3.5:4b` has architecture `qwen3_5`, 4.5B params, 262,144 context, nvfp4. Capabilities are completion, vision, thinking (false/true, default true), tools, with defaults temperature 1, top_k 20, top_p 0.95, presence_penalty 1.5. `ollama ps` showed gemma4:12b on the **`mlx` runner, 100% GPU**.
- [Local test] **qwen3.5:4b**, image + JSON schema + `think:false`:
  - Cold call: **13.4 s** wall (load 4.77 s; prompt eval of 325 tokens including the image took 5.46 s; 81 output tokens at 35 tok/s).
  - Warm call: **2.0 s** wall (prompt eval 0.15 s because the prompt and image were cached; 73 tokens at **42.8 tok/s**).
  - The `thinking` field was empty both times, and the JSON was valid both times.
- [Local test] **gemma4:12b**, image + `think:false`:
  - No schema: 5.7 s cold, 4.3 s warm (173 prompt tokens, about 52 output tokens at **12–13 tok/s**).
  - With a JSON schema and a user message only: 7.0 s, valid JSON, 78 tokens at 11.5 tok/s.
  - With a JSON schema **and a system message**: it produced valid JSON, then **emitted newlines without stopping** until `num_predict` (300) was hit (`done_reason: "length"`). An earlier identical call without `num_predict` was still running after more than 9 minutes and had to be killed. At that point memory showed only 10% free and heavy pageouts, because qwen3.5:4b had also been resident.
- Community benchmark: `gemma4:12b-mlx` on an M2 Pro 16 GB averaged ~25.5 tok/s (24.7–27.2) under Ollama 0.31.1. TTFT ranged widely, from ~610 ms to 8.1 s. The GGUF `gemma4:12b` (Q4_K_M) ran at 18.5 tok/s — [MetriLLM M2 Pro result](https://metrillm.dev/result/6639935a-d533-4520-aa65-5583015d1404), [MetriLLM gemma4:12b GGUF](https://metrillm.dev/result/e4403b7f-c400-47c9-bb45-5628f67efe0e), [MetriLLM gemma4:12b-mlx model page](https://metrillm.dev/models/gemma4-12b-mlx)
- On an M2 Pro (32 GB), dense Gemma 4 12B decoded at 22.1 tok/s on MLX and 19.7 tok/s on llama.cpp (~490-token prompt, 128 generated tokens) — [Tech Centurion](https://www.techcenturion.com/mlx-vs-gguf)
- On an M2 Pro MacBook 16 GB (Ollama 0.32.4), median of 3 runs of 1000 tokens each: `gemma4:e2b` 61.8 tok/s vs `e2b-mlx` 74.2 tok/s (1.20x), and `gemma4:e4b` 32.6 tok/s vs `e4b-mlx` 37.9 tok/s (1.16x). The author did not report TTFT or prompt-eval speed — [Adam Jones blog](https://adamjones.me/blog/ollama-mlx-gemma4/)
- Qwen3.5-4B model card scores (vendor-reported): MMMU 77.6, MMMU-Pro 66.3, VideoMME 76.9 (w/o subs) and 83.5 (w/ subs), RefCOCO avg 88.1, **CountBench 96.3**, **ERQA 54.0, EmbSpatialBench 81.3, RefSpatialBench 54.6**, MathVista-mini 85.1 — [Qwen/Qwen3.5-4B model card](https://huggingface.co/Qwen/Qwen3.5-4B)
- Gemma 4 12B "Unified" scores: MMMU-Pro 69.1%, MATH-Vision 79.7%, MedXPertQA MM 48.7%. E4B scores: MMMU-Pro 52.6%, MATH-Vision 59.5% — [Gemma 4 model card](https://gemma.ai/models/gemma-4/model-card/)

### Inferences
- Qwen3.5-4B reports MMMU-Pro 66.3 against Gemma 4 12B's 69.1. That is close on paper at about a third of the size and roughly 3x the decode speed in our test, so it wins the latency budget. Gemma 4 12B is the better pick when visual judgement matters more than speed.
- Our gemma4:12b decode speed (12 tok/s) is about half the community MLX figure (25 tok/s). The likely cause is memory pressure on 16 GB: other apps plus the earlier co-resident qwen model. The browser tab with webcam and MediaPipe will also use memory. Plan for 12–25 tok/s.
- Run one VLM at a time. Set `keep_alive` long (e.g. `"30m"` or `-1`) on the chosen model. Unload the other with `keep_alive: 0` before switching. Loading both (~12 GB) on 16 GB caused swapping in our test.
- Always set `options.num_predict` (e.g. 200–300), use an `AbortController` timeout, and validate with Zod. This guards against the observed gemma4 whitespace runaway.
- Warm-path latency is dominated by image prefill plus output length. Keep output JSON short (<100 tokens) and send a warm-up request at session start to absorb the 5–13 s cold load.

### Gaps
- No published M2 Pro benchmark of qwen3.5:4b in Ollama was found. Our single local measurement is the only datapoint.
- No measured TTFT for multi-image (3–4 frame) requests was taken on this machine. Recommend timing it in-app.
- No GitHub issue was found documenting the gemma4 + `format` + system-prompt newline runaway. The closest related material covers unbounded-whitespace grammar rules in general ([Ollama structured outputs article](https://dev.to/jangwook_kim_e31e7291ad98/ollama-structured-outputs-in-practice-getting-type-safe-json-from-local-llms-with-pydantic-m38)). It may be specific to Ollama 0.40.17 and the nvfp4 MLX runner.

## Key Question B: Exact Ollama API request (image + JSON-schema structured output + think:false) and the CORS config for a page on localhost:5173

### Takeaway
POST to `http://localhost:11434/api/chat` with `messages[].images` holding **raw base64 without the `data:` prefix**, `format` as a JSON Schema object, `think: false`, `stream: false`, and `options.num_predict` plus `temperature: 0`. **No CORS configuration is needed for `http://localhost:5173`**, because Ollama's default allowed origins include `http://localhost:*` and `http://127.0.0.1:*`. This was verified on this machine with `OLLAMA_ORIGINS` unset. You only need `OLLAMA_ORIGINS` if the page is served from a LAN IP or hostname, or from a custom scheme.

### Cited Findings
- `/api/chat` accepts a JSON Schema in `format`. Images go in the message `images` array. Ollama recommends temperature 0 and also putting the schema in the prompt to ground output. The OpenAI-compatible API supports structured output via `response_format` — [Ollama structured outputs docs](https://docs.ollama.com/capabilities/structured-outputs)
- `think: false` requests no thinking output. Models that can't disable thinking fall back to their lowest level. Chat responses return `message.thinking` and `message.content` — [Ollama thinking docs](https://docs.ollama.com/capabilities/thinking)
- Default allowed origins (when `OLLAMA_ORIGINS` is unset):
  - `http://` and `https://` for `localhost`, `127.0.0.1` and `0.0.0.0`, each both bare and with `:*` (any port)
  - `app://*`, `file://*`, `tauri://*`, `vscode-webview://*`, `vscode-file://*`
  - Values in `OLLAMA_ORIGINS` are added to these defaults.
  - Source: [ollama envconfig/config.go](https://raw.githubusercontent.com/ollama/ollama/main/envconfig/config.go)
- If Ollama runs as the macOS app, set env vars with `launchctl setenv` and restart the app. `OLLAMA_KEEP_ALIVE` defaults to 5 min, and a request's `keep_alive` overrides it (`-1` keeps the model loaded, `0` unloads it). The default context is 4096 tokens per the FAQ, overridable per request with `options.num_ctx`. The code's help text says the default is 4k/32k/256k depending on VRAM — [Ollama FAQ](https://docs.ollama.com/faq), [config.go](https://raw.githubusercontent.com/ollama/ollama/main/envconfig/config.go)
- [Local test] A preflight `OPTIONS /api/chat` with `Origin: http://localhost:5173` returned:
  - `Access-Control-Allow-Origin: http://localhost:5173`
  - `Access-Control-Allow-Methods: GET,POST,PUT,PATCH,DELETE,HEAD,OPTIONS`
  - `Access-Control-Allow-Headers: Authorization,Content-Type,...`
  - `Access-Control-Max-Age: 43200`

  `launchctl getenv OLLAMA_ORIGINS` was empty. A request with `Origin: http://192.168.1.5:5173` got **no** Allow-Origin header.

Exact request used, adapted for the browser. This request shape was validated locally with both models:

```js
const res = await fetch("http://localhost:11434/api/chat", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  signal: AbortSignal.timeout(15000),
  body: JSON.stringify({
    model: "qwen3.5:4b",            // or "gemma4:12b"
    stream: false,
    think: false,                   // disables reasoning trace
    keep_alive: "30m",
    format: {                       // JSON Schema → constrained decoding
      type: "object",
      properties: {
        verdict_echo: { type: "string", enum: ["pass", "fail"] },
        feedback: { type: "string", maxLength: 200 },
        visual_flags: { type: "array", items: { type: "string",
          enum: ["none", "loss_of_balance", "trunk_compensation", "hip_hike",
                 "unstable_chair", "obstruction", "person_not_fully_visible"] } },
        escalate: { type: "boolean" }
      },
      required: ["verdict_echo", "feedback", "visual_flags", "escalate"]
    },
    options: { temperature: 0, num_ctx: 8192, num_predict: 250 },
    messages: [
      { role: "system", content: "You are a physiotherapy coach. Use ONLY numbers from EVIDENCE. Reply as JSON matching the schema." },
      { role: "user",
        content: "EVIDENCE:\n| metric | measured | limit | pass | ±err |\n| knee_flexion | 82° | ≤90° | pass | 5° |\nLook at the keyframes for balance/compensation/unsafe setup.",
        images: [b64Frame1, b64Frame2, b64Frame3] }   // raw base64, no "data:image/jpeg;base64," prefix
    ]
  })
});
const out = JSON.parse((await res.json()).message.content);
```

Equivalent curl: `curl http://localhost:11434/api/chat -d @req.json` with the same body.

CORS: nothing is needed for `http://localhost:5173` or `http://127.0.0.1:5173`. For a Vite `--host` LAN URL, run `launchctl setenv OLLAMA_ORIGINS "http://192.168.*:5173"` (or the exact origin) and restart Ollama.

### Inferences
- Safari and Chrome treat `http://localhost` as a secure context, so `getUserMedia` (webcam) works without HTTPS and mixed-content rules aren't triggered when calling `http://localhost:11434`.
- In our test, gemma4 produced the runaway only when we combined a system message with `format`, so `num_predict` is mandatory with gemma4. Another option is to stream (`stream: true`), parse incrementally, and abort once the JSON object closes.
- Tool calling works through the same endpoint with a `tools: [...]` array. The response contains `message.tool_calls`. Both local models advertise the `tools` capability. The exact tool-call loop was not tested this session.

### Gaps
- We did not test whether Ollama's `format` schema enforces `maxLength`/`enum`. Ollama converts schemas to grammars, and support for every JSON Schema keyword is not documented on the page fetched. Validate client-side.
- We did not test Ollama's handling of `tools` combined with `format` in the same request.

## Key Question C: What do Gemma 4 and Qwen3.5 actually offer? (verification of official release info)

### Takeaway
**Both exist and are verified.** Gemma 4 (Google, Apache 2.0) launched in April 2026 with E2B, E4B, 26B-A4B MoE and 31B dense. The current model card also lists a **12B "Unified" encoder-free** model with text, image and audio input. The locally installed `gemma4:12b` (arch `gemma4_unified`) is that model. Qwen3.5 (Alibaba, Apache 2.0) small dense models at 0.8B, 2B, 4B and 9B are natively multimodal (text, image, video). They are hybrid Gated-DeltaNet models with 262K context, and thinking is on by default.

### Cited Findings
- **Gemma 4 sizes** (model card):
  - E2B: 2.3B effective (5.1B with embeddings), 128K context, text/image/audio
  - E4B: 4.5B effective (8B with embeddings), 128K, text/image/audio
  - **12B Unified: 11.95B, 256K, text/image/audio**
  - 26B A4B MoE: 25.2B total / 3.8B active, 256K, text/image
  - 31B dense: 30.7B, 256K, text/image

  Source: [Gemma 4 model card](https://gemma.ai/models/gemma-4/model-card/)
- The April 2 launch blog lists only four sizes (E2B, E4B, 26B MoE, 31B dense). The 12B appears in the later model card, so it was a later addition — [Google blog: Gemma 4](https://blog.google/innovation-and-ai/technology/developers-tools/gemma-4/); [model card](https://gemma.ai/models/gemma-4/model-card/)
- Gemma 4 12B is "encoder-free": it projects raw image patches and audio waveforms directly into the LLM embedding space with lightweight linear layers, and it can be fine-tuned in one pass — [Gemma 4 model card](https://gemma.ai/models/gemma-4/model-card/)
- Gemma 4 media and output features:
  - Video is processed as frames, up to 60 s at 1 fps. Audio is limited to 30 s and to E2B/E4B/12B.
  - Visual token budgets are **70, 140, 280, 560, 1120** (lower budgets for video/classification), with variable aspect ratio.
  - Native function calling.
  - Thinking is toggled with a `<|think|>` token in the system prompt. Except on E2B/E4B, the model still emits an empty thought block when thinking is off.

  Source: [Gemma 4 model card](https://gemma.ai/models/gemma-4/model-card/)
- **Qwen3.5 small series** (0.8B/2B/4B/9B dense, Apache 2.0) was released on March 2, 2026. It processes text, image and video with one architecture and has 262K context. Artificial Analysis calls the 9B and 4B the most intelligent multimodal models under 15B — [DeepLearning.AI The Batch](https://www.deeplearning.ai/the-batch/alibabas-latest-flagship-models-are-open-weights-moe-performers-in-sizes-from-less-than-1b-parameters), [Artificial Analysis](https://artificialanalysis.ai/articles/qwen3-5-small-models). The HF card's citation says "February 2026" ([Qwen3.5-4B card](https://huggingface.co/Qwen/Qwen3.5-4B)). This is probably the family release date versus the small-model drop; it is minor and flagged here.
- **Qwen3.5-4B architecture**:
  - 32 layers, hidden size 2560, as 8 blocks of (3× Gated DeltaNet→FFN + 1× Gated Attention→FFN)
  - Vision encoder, trained with multi-token prediction
  - 262,144 native context, extensible to ~1M with YaRN
  - Video via `video_url` (vLLM default 2 fps)
  - Thinking on by default, disabled with `enable_thinking: False`; the `/think` and `/nothink` soft switches are not supported
  - Tool calling uses the `qwen3_coder` parser
  - Recommended non-thinking sampling: temp 0.7, top_p 0.8, top_k 20, presence_penalty 1.5

  Source: [Qwen3.5-4B model card](https://huggingface.co/Qwen/Qwen3.5-4B)
- The Qwen3.5 family also includes medium models: 122B-A10B, 35B-A3B, 27B and hosted Flash — [DeepLearning.AI](https://www.deeplearning.ai/the-batch/alibabas-latest-flagship-models-are-open-weights-moe-performers-in-sizes-from-less-than-1b-parameters)

### Inferences
- The local `gemma4:12b` reports 12.4B params in `ollama show` against 11.95B on the card. The difference is likely embeddings or projector counting. Its 262,144 context matches the card's 256K.
- Gemma 4's 70–280 visual-token budgets suit ASHWIN's multi-keyframe use. Ollama does not appear to expose a per-request token-budget knob (not verified), so control cost by downscaling images client-side.
- Qwen3.5-4B's spatial benchmarks (EmbSpatialBench 81.3, RefSpatialBench 54.6, ERQA 54.0) are the closest proxies for body-in-space reasoning among the candidates. No pose-specific benchmark is reported for either model.

### Gaps
- The Gemma 4 technical report (referenced as "2607" on the card) was not fetched. No pose, fitness or motion-specific results were found for Gemma 4 or Qwen3.5.
- We did not verify whether Ollama exposes Gemma 4's visual-token budget or a video input path. In Ollama, video must be sent as individual frames in `images`.

## Objective 1: Runtime comparison (setup, image/video input, structured output, tool calling, Apple Silicon speed)

### Takeaway
Ollama is the lowest-effort, best-supported option and is already installed. It has an MLX runner on Apple Silicon, native CORS for localhost, JSON-schema `format`, tools and `think`. mlx-vlm and llama.cpp are credible OpenAI-compatible fallbacks. In-browser options (WebLLM, transformers.js, MediaPipe) remove the server but lack mature 4B+ VLM support, and MediaPipe's LLM Inference API is in maintenance mode.

### Cited Findings
- **Ollama:**
  - REST `/api/chat` with `images`, `format` JSON schema, `think`, and an OpenAI-compatible `response_format` — [structured outputs](https://docs.ollama.com/capabilities/structured-outputs), [thinking](https://docs.ollama.com/capabilities/thinking)
  - Default CORS covers localhost ports — [config.go](https://raw.githubusercontent.com/ollama/ollama/main/envconfig/config.go)
  - The MLX builds are ~1.16–1.20x faster than the standard builds on an M2 Pro — [Adam Jones](https://adamjones.me/blog/ollama-mlx-gemma4/)
  - [Local test] gemma4:12b already runs on the `mlx` runner.
  - Flash attention is enabled automatically when supported — [FAQ](https://docs.ollama.com/faq)
- **mlx-vlm:**
  - Install with `pip install -U mlx-vlm`. Serve with `mlx_vlm.server --port 8080`, which exposes OpenAI-compatible chat completions, responses, and audio speech/transcription endpoints.
  - Structured output via OpenAI `json_schema` (not with speculative decoding).
  - Model table includes Gemma 4 (with MTP/EAGLE-3 speculative decoding), Qwen3.5, Qwen3-VL, Moondream 2/3, MiniCPM-V 4.6/4.7, and Phi-4 multimodal / reasoning-vision.
  - Video for select models (Qwen2/2.5-VL, LLaVA-OneVision, Idefics3, etc.).
  - General tool calling is not documented.

  Source: [mlx-vlm GitHub](https://github.com/Blaizzy/mlx-vlm)
- MLX decodes about 12% faster than llama.cpp for Gemma 4 12B on an M2 Pro (22.1 vs 19.7 tok/s) — [Tech Centurion](https://www.techcenturion.com/mlx-vs-gguf)
- **llama.cpp `llama-server`** (via libmtmd):
  - `-hf <repo>` auto-loads the model plus its mmproj; `--mmproj` is available for local files.
  - Image input goes through OpenAI-compatible `/chat/completions`.
  - Pre-quantized vision repos exist for Gemma 3 (4/12/27B), **Gemma 4 E2B/E4B/26B-A4B/31B (no 12B listed)**, Qwen2.5-VL 3B/7B, SmolVLM/SmolVLM2, InternVL2.5/3, Moondream2, and others.
  - Video is listed only for the SmolVLM2 Video GGUFs. Gemma 4 E2B/E4B support mixed audio+vision.
  - Qwen3-VL and Qwen3.5 are not in this doc's list.

  Source: [llama.cpp multimodal.md](https://raw.githubusercontent.com/ggml-org/llama.cpp/master/docs/multimodal.md)
- **MediaPipe LLM Inference (Web):**
  - Gemma 3n E2B/E4B accept image and audio input. Images can be passed as URLs or image/video/canvas objects, and `maxNumImages` sets the per-prompt limit.
  - Needs WebGPU and loads `.litertlm` files.
  - The API is **maintenance-only; migrate to the LiteRT-LM JS API**.

  Source: [MediaPipe LLM Inference web guide](https://developers.google.com/edge/mediapipe/solutions/genai/llm_inference/web_js)
- **WebLLM / transformers.js:**
  - WebLLM compiles models to WebGPU via TVM and offers an OpenAI-style API. One blog counts 163 prebuilt models.
  - Transformers.js covers vision and speech tasks with a WASM fallback.
  - An academic benchmark found other in-browser engines ranged from 2.2x slower to 1.4x faster than WebLLM.
  - The search found no confirmation that Qwen3.5 or Gemma 4 run in-browser. Version numbers conflict between blogs (Transformers.js 4.2–4.3, WebLLM 0.2.83–0.2.85).

  Sources: [pinggy](https://pinggy.io/blog/run_llm_in_browser_webgpu/), [mograblog](https://mograblog.com/2026/09/webllm-running-smart-models-in-browser), [arXiv 2610.39761](https://arxiv.org/pdf/2610.39761v1)

### Inferences
- Summary matrix (setup effort / image / video / structured output / tools / speed):
  - **Ollama**: minimal (installed) / yes / frames only / JSON schema `format` / yes / MLX runner, ~12–43 tok/s measured
  - **LM Studio**: low (GUI, OpenAI server) / yes / – / OpenAI `response_format` / yes / MLX + GGUF engines. *Not verified this session.*
  - **mlx-vlm**: medium (Python) / yes / select models / `json_schema` / undocumented / fastest raw MLX
  - **llama.cpp**: medium (build or brew) / yes / SmolVLM2 only / grammar + JSON schema / yes / ~10% slower than MLX
  - **WebLLM / transformers.js / MediaPipe**: high integration effort / limited VLM catalog / – / partial / partial / competes with MediaPipe pose for the GPU in the same tab
- For a ~20-hour budget, building on anything other than Ollama is only worth it if Ollama blocks on a bug. Hide the endpoint behind an OpenAI-compatible adapter so swapping to LM Studio, mlx-vlm or llama-server is a URL change.

### Gaps
- LM Studio docs (OpenAI-compatible server, CORS toggle, MLX engine, structured output) were not fetched this session, so treat its details above as unverified.
- We found no reliable Apple Silicon latency numbers for in-browser VLMs (SmolVLM, Florence-2, Moondream, Qwen-VL ONNX) in transformers.js, or for WebLLM vision models. The list of WebLLM VLM models was not verified.
- We did not check whether llama.cpp now supports Gemma 4 12B Unified, Qwen3-VL or Qwen3.5 mmproj; they are absent from the doc list fetched.

## Objective 2: Candidate VLMs that fit in 16 GB (multi-image/video, spatial/pose ability, speed)

### Takeaway
On verified data, Qwen3.5-4B and Gemma 4 12B are the strongest small VLMs available here. Qwen3-VL 4B/8B, MiniCPM-V 4.5 (8.7B) and Moondream 3 (9B MoE, 2B active) are alternatives. **No VLM is good at temporal counting or fine motion**: open 4B models score about 6% on rep counting. That supports ASHWIN's design of measuring with the rule engine and using the VLM only for narration and coarse visual flags.

### Cited Findings
- **PushupBench** (446 clips, average 36.7 s): the best frontier model reached 42.1% exact rep-count accuracy, while **open-source 4B models scored ~6%**. VLMs "recognize what happens but fail to count how many times" and often guess the most common count — [PushupBench arXiv 2604.23407](https://arxiv.org/abs/2604.23407)
- **FormCoach** (Aug 2025) benchmarks VLMs on 1,700 expert-annotated user/reference video pairs across 22 strength and mobility exercises, using rubric-based evaluation — [FormCoach](https://www.researchgate.net/publication/394439765_FormCoach_Lift_Smarter_Not_Harder)
- The QEVD fitness coaching dataset and StreamVLM baseline are documented in [NeurIPS 2024 "What to Say and When to Say it"](https://proceedings.neurips.cc/paper_files/paper/2024/file/8aa695b5d6bf9e958d4e56b22c9b859d-Paper-Datasets_and_Benchmarks_Track.pdf). MotionBench (CVPR 2025) targets fine-grained motion understanding — [MotionBench](https://openaccess.thecvf.com/content/CVPR2025/papers/Hong_MotionBench_Benchmarking_and_Improving_Fine-grained_Video_Motion_Understanding_for_Vision_CVPR_2025_paper.pdf). FitAQA (fitness action quality assessment for MLLMs) exists, but its results were not retrieved — [FitAQA](https://arxiv.org/pdf/2608.08736)
- **Qwen3-VL**:
  - Dense 2B/4B/8B (plus 32B and MoE variants) — [Qwen3-VL Technical Report](https://arxiv.org/pdf/2511.21631)
  - Secondhand scores: MMMU 67.4 / DocVQA 95.3 for 4B, and MMMU 69.6 / DocVQA 96.1 for 8B — [tinyweights guide](https://tinyweights.dev/posts/best-local-vision-language-models-2026/). This is a lower-quality secondary source.
- **MiniCPM-V 4.5**: 8.7B, OpenCompass average 77.0, oriented to OCR and video — [tinyweights](https://tinyweights.dev/posts/best-local-vision-language-models-2026/). mlx-vlm lists MiniCPM-V 4.6/4.7 — [mlx-vlm](https://github.com/Blaizzy/mlx-vlm)
- **Moondream 3 Preview**: 9B MoE with 2B active, strong at pointing and grounding — [tinyweights](https://tinyweights.dev/posts/best-local-vision-language-models-2026/); supported in mlx-vlm — [mlx-vlm](https://github.com/Blaizzy/mlx-vlm)
- **SmolVLM2**: 256M/500M/2.2B GGUFs. The 256M/500M Video-Instruct builds are the only video GGUFs in llama.cpp — [llama.cpp multimodal.md](https://raw.githubusercontent.com/ggml-org/llama.cpp/master/docs/multimodal.md)
- **InternVL3** (1B/2B/8B/14B) GGUFs exist — [llama.cpp multimodal.md](https://raw.githubusercontent.com/ggml-org/llama.cpp/master/docs/multimodal.md). InternVL3.5 2B/4B/8B appear in a 2026 multilingual document-understanding benchmark, but its extracted scores were unreliable — [arXiv 2611.14758](https://arxiv.org/pdf/2611.14758)
- **Gemma 3n** E2B/E4B accept image+audio input in the browser via MediaPipe — [MediaPipe web guide](https://developers.google.com/edge/mediapipe/solutions/genai/llm_inference/web_js)
- Qwen3.5-4B scores CountBench 96.3 and VideoMME 76.9 — [model card](https://huggingface.co/Qwen/Qwen3.5-4B). Static-image counting is strong, but PushupBench shows that temporal counting is a different and much weaker skill.
- [Local test] **Grounding / hallucination finding:**
  - Both models, primed by a knee-flexion prompt, described an abstract wallpaper as body-related. qwen3.5:4b said it was "resembling stylized representations of knee flexion angles". gemma4:12b (with the system prompt) said it was "a stylized, abstract representation of a knee joint range of motion measurement".
  - qwen3.5:4b also mis-narrated the numbers on both runs, turning ±5° error into the margin. It wrote "82 degrees, which is 5 degrees below your limit of 90" (true margin = 8°).
  - gemma4:12b's numbers were correct ("82deg ... within the 90deg limit ... pass with an error of 5deg").
  - Without the system prompt, gemma4:12b correctly said the image "does not appear to relate to the provided data regarding knee flexion".

### Inferences
- Shortlist for this machine:
  - Default: **Qwen3.5-4B** (installed, fast, best reported spatial scores among the verified candidates)
  - Accuracy fallback: **Gemma 4 12B** (installed, better numeric faithfulness in our tiny test, audio)
  - Speed fallback if needed: Gemma 4 E4B (`gemma4:e4b-mlx`, ~38 tok/s on an M2 Pro) or Qwen3.5-2B
  - Optional specialist: Moondream 3 for "point to the chair / is the person fully in frame" grounding via mlx-vlm
- Never ask the VLM to compute angles, margins or rep counts. Pass precomputed fields (e.g. `margin_deg: 8`) so the model copies numbers rather than doing arithmetic. Our test showed a 4B model getting the subtraction wrong.
- Prompt-induced hallucination is real. Visual-flag prompts should be neutral ("list any of these issues if clearly visible, else 'none'") and should include a `person_not_fully_visible` or `uncertain` escape option.

### Gaps
- Qwen2.5-VL 3B/7B, Phi-4-multimodal, LLaVA-OneVision and InternVL3.5 have no verified 2026 tok/s or TTFT on M2/M3 and no pose-specific benchmark results. Their 16 GB fit is assumed from sizes (≤9B at 4-bit), not verified.
- Moondream 3 final (non-preview) release status was not verified.
- No benchmark specifically evaluates VLMs on physiotherapy, ROM or compensation detection. FormCoach results per model were not retrieved.

## Objective 3: Practical guidance (keyframes, resolution, skeleton overlays, grounding, think:false, latency)

### Takeaway
Send **2–4 keyframes** (start, peak or end-range, a mid-movement frame, and optionally a worst-error frame) at **~384–512 px on the long side, JPEG quality ~0.8**, as one image per frame or as one 2×2 contact sheet. Disable thinking, cap output tokens, force a small JSON schema with enums, and pass precomputed numbers. With qwen3.5:4b warm, expect roughly 2–5 s per set. With gemma4:12b, expect roughly 5–10 s.

### Cited Findings
- Gemma 4 recommends lower visual token budgets (70/140/280) for classification, captioning and video, and higher budgets for OCR and small text — [Gemma 4 model card](https://gemma.ai/models/gemma-4/model-card/)
- Gemma 4 video is 1 fps frames, up to 60 s — [model card](https://gemma.ai/models/gemma-4/model-card/). The Qwen3.5 default video sampling is 2 fps — [Qwen3.5-4B card](https://huggingface.co/Qwen/Qwen3.5-4B)
- [Local test] One 512 px JPEG produced 325 prompt tokens total on qwen3.5:4b (5.5 s cold prefill, ~0.15 s once cached) and 173 tokens on gemma4:12b (1.4 s prefill). Output length was the main warm-path cost: ~75 tokens took 1.7 s on qwen and ~6.8 s on gemma.
- `think:false` worked on both models. `message.thinking` came back empty or absent — [Local test]; API semantics from [Ollama thinking docs](https://docs.ollama.com/capabilities/thinking). Gemma 4 natively still emits an empty thought block when thinking is off (12B and larger) — [model card](https://gemma.ai/models/gemma-4/model-card/)
- Ollama recommends temperature 0 and including the schema in the prompt — [structured outputs](https://docs.ollama.com/capabilities/structured-outputs)
- VLMs are weak at temporal counting and motion detail — [PushupBench](https://arxiv.org/abs/2604.23407)

### Inferences
- **Skeleton overlays** (design advice, no benchmark found):
  - Draw MediaPipe landmarks as thick (3–4 px), high-contrast lines with color by side (e.g. left = cyan, right = magenta).
  - Label only the joints the rule checks, with the *measured* angle text (e.g. "R knee 82°"), and mark failures in red.
  - Consider sending the raw frame and the overlaid frame as two images, so the overlay doesn't hide setup cues such as chair wheels.
  - Keep labels large, since text below ~14 px at 512 px is hard for small VLMs.
- **Grounding pattern**:
  - (1) The rule engine produces an evidence table with ids.
  - (2) The prompt says "copy numbers only from EVIDENCE; reference rows by id".
  - (3) The schema separates `verdict_echo` (enum, must match the rule engine) from free-text `feedback`. `visual_flags` is an enum list, and `escalate` is a boolean.
  - (4) Post-validate: regex all numbers in `feedback` and reject or regenerate if any isn't in the evidence table. Reject if `verdict_echo` disagrees with the rule engine.
  - (5) If the check fails, fall back to a templated sentence.
- **Agentic tools**: keep the tool loop short (≤2 rounds). Simpler still, pre-call `get_measurements` and `check_rule` deterministically and give the model only `escalate` as a tool. Every round adds prefill plus decode time.
- **Latency budget for qwen3.5:4b, warm**:
  - Image prefill: ~0.3–1.5 s for 3 × 384 px frames (estimated, not measured)
  - Decode: ≤100 tokens at ~40 tok/s ≈ 2.5 s
  - Total: ~3–4 s
  - Keep the model warm with `keep_alive: -1` and a warm-up call when the app loads. Run the VLM *after* the set ends and play the rule-engine verdict immediately via TTS, so the VLM output arrives as a follow-up.

### Gaps
- No published study was found on whether skeleton overlays improve VLM pose judgements, or on the best keyframe count and resolution for exercise assessment. The recommendations above are engineering inferences and should be A/B tested on recorded clips.
- Multi-image prefill time on this machine was not measured.

## Objective 4: Local speech (Web Speech API vs. on-device alternatives)

### Takeaway
For TTS, `speechSynthesis` with macOS system voices is a practical zero-setup choice; check `voice.localService === true` to pick on-device voices. Kokoro-82M via `kokoro-js` is a higher-quality fully in-browser option. For ASR, the Web Speech API may send audio to a server unless you set `recognition.processLocally = true` and an on-device language pack is installed. Whisper via transformers.js (whisper-base or whisper-tiny, WebGPU, q4) is the guaranteed-local fallback.

### Cited Findings
- MDN on where speech recognition runs:
  - "The browser decides where speech recognition is performed... your audio might be sent to a server-based recognition service... or it might be processed on the user's device."
  - Set `SpeechRecognition.processLocally = true` (default `false`) to require on-device recognition. This needs a one-time language-pack download and then works offline.
  - If the pack is missing, `start()` fires an `error` with `service-not-allowed`.
  - `available()` returns `unavailable` / `downloadable` / `downloading` / `available`, and `install()` downloads packs.
  - Access is gated by the `on-device-speech-recognition` Permissions-Policy (default `self`).

  Source: [MDN Using the Web Speech API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API/Using_the_Web_Speech_API)
- Speech synthesis uses the OS speech system "as available". MDN's guide page does not discuss `localService` — [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API/Using_the_Web_Speech_API)
- **kokoro-js**:
  - Runs Kokoro-82M fully in-browser on Transformers.js, on WebGPU or WASM.
  - dtypes fp32/fp16/q8/q4/q4f16, with fp32 recommended for WebGPU.
  - Model `onnx-community/Kokoro-82M-v1.0-ONNX`; `TextSplitterStream` supports streaming.

  Sources: [kokoro-js npm](https://npmjs.com/package/kokoro-js), [kokoro-js README](https://app.unpkg.com/kokoro-js@1.2.1/files/README.md), [Kokoro WebGPU space](https://huggingface.co/spaces/motionlabs/kokoro-webgpu/blob/main/README.md)
- **Whisper in transformers.js**: the `automatic-speech-recognition` pipeline runs `onnx-community/whisper-base` with `device:'webgpu', dtype:'q4'`. A full in-tab voice agent (ASR → LLM → TTS) runs on Transformers.js v4 with a WASM fallback — [LogRocket](https://blog.logrocket.com/voice-ai-agent-browser/)
- mlx-vlm's server also exposes OpenAI-compatible audio speech and transcription endpoints — [mlx-vlm](https://github.com/Blaizzy/mlx-vlm)
- Gemma 4 12B and E2B/E4B accept audio input up to 30 s — [Gemma 4 model card](https://gemma.ai/models/gemma-4/model-card/). The local `gemma4:12b` reports the `audio` capability — [Local test]

### Inferences
- Recommended stack:
  - TTS: `speechSynthesis` with a `localService` voice (instant, no download), or Kokoro if voice quality matters (expect a ~80–300 MB model download and some GPU contention with MediaPipe).
  - ASR for short commands ("pause", "next", "it hurts"): Web Speech with `processLocally = true` where supported, otherwise Whisper-tiny or base in a Web Worker.
- For privacy claims, check `processLocally` support at runtime and refuse server-based recognition. Do not rely on the browser default.
- Sending patient audio to gemma4:12b for voice commands is possible but too heavy and slow next to Whisper-tiny for simple intents.

### Gaps
- No verified data on which browsers (Chrome or Safari versions) ship `processLocally`, or on Safari's recognition backend. Chrome's default recognition has historically been server-based, but that wasn't re-verified this session.
- No measured Kokoro or Whisper latency on an M2 Pro in the browser. The available speed claims are anecdotal.
- `SpeechSynthesisVoice.localService` semantics were not fetched from MDN this session.
