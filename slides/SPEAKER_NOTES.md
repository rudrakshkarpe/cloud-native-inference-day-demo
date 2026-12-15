# Dissecting an Inference Request: speaker notes

Cloud Native Inference Day, New Delhi. 25 minute slot: about 20 minutes of talk, 5 minutes of questions.
Planned talk time: 18:25, which leaves slack for the room.

`[→ reveal]` means press → once. Every number on screen comes from `data.js`, generated from the demo repo's `summary.json`.

## 1. Title (0:30, starts at 0:00)

Good morning. When a user says "the model is slow", what they mean is: I waited for my token. Today we dissect one request, from the cloud-native layers down to the GPU, and ask where its time went.

Everything in this talk is measured on one NVIDIA L40S, running Qwen 2.5 7B on vLLM 0.32. The raw data, scripts and dashboards are public, and I will share the link at the end.

## 2. Who I am (0:20, starts at 0:30)

I am Rudraksh. I work on inference at Simplismart, so most of my week is spent on exactly this question: a request was slow, where did the time go?

## 3. The incident (1:00, starts at 0:50)

**On screen:** Every dashboard is green.

Here is a normal on-call moment. Availability 100%. Throughput steady. Median time to first token half a second. And the GPU at 99 percent. Everything is green.

[→ reveal] But one user complains. Their request took 2.3 seconds before the first token appeared. Same prompt size as everyone else. This is the p99 TTFT from our own traces.

[→ reveal] Where did that time go? The gateway, the router, the queue, prefill, the GPU? Each of these layers needs a different tool. Most teams only have the first two.

[→ reveal] The thesis of this talk: tracing finds the slow stage, profiling explains it. Keep an eye on that GPU utilization tile. It is lying, and we will prove it.

## 4. One request, two clocks (1:05, starts at 1:50)

**On screen:** One request, two clocks.

Before any tool, one mental model. A request has two clocks.

[→ reveal] Clock one, time to first token. In this real span, queue time was almost zero, prefill took 327 milliseconds, and another 158 went to the API server, detokenizing and sending the first event. 485 milliseconds total.

[→ reveal] Clock two, time per output token. Decode produces one token per engine step. 255 more tokens at 34 milliseconds each, 8.6 seconds.

[→ reveal] These two clocks break for different reasons. TTFT is about waiting: queues, long prompts, cache misses. TPOT is about the batch: how many requests share each step, and whether the KV cache is full. So the first question for any slow request is always: which clock?

## 5. The map (1:15, starts at 2:55)

**On screen:** Seven layers between a prompt and a kernel.

Here is the map. On top, the llm-d stack: a gateway with an Envoy proxy, and the Endpoint Picker, which decides which vLLM pod gets each request.

[→ reveal] The request goes client, gateway; Envoy asks the picker which pod; the request lands in the vLLM API server, the engine schedules it, and the GPU worker runs it. Tokens stream back the same way. The pods also feed KV-cache events and load back to the picker, so it can route by prefix.

[→ reveal] Underneath, the telemetry. Spans go to an OpenTelemetry Collector and Jaeger. Prometheus scrapes vLLM and DCGM. And the profilers, which we only attach for seconds at a time.

[→ reveal] That gives seven layers: the client, engine metrics, traces, GPU counters, the CPU, GPU kernels, and the full GPU timeline. Let us walk through them in that order, cheapest first.

## 6. The bench and the rules (0:50, starts at 4:10)

**On screen:** One GPU, 21 runs, four rules.

Quickly, the setup. One L40S, Qwen 2.5 7B, vLLM 0.32. One script runs 21 benchmark runs in about 36 minutes. DCGM records the GPU every half second.

[→ reveal ×4] Four rules. Warm up before every measured run. Change one flag at a time. Record GPU counters on every run, not just the interesting one. And keep the raw data. I will show you one place where our runs were not independent, and the metrics caught it.

## 7. L1 · Client (1:10, starts at 5:00)

**On screen:** Which clock is slow?

Layer one is the client. vllm bench serve, sweeping concurrency from 1 to 64. It costs nothing and it answers the first question: which clock?

[→ reveal] p99 time to first token: 33 milliseconds alone, 4.5 seconds at 64 concurrent requests. 136 times worse.

[→ reveal] Median time per token: 20 milliseconds to 33. Only 1.6 times worse.

[→ reveal] So under load our users mostly wait to start, not to read. That points at the queue and the scheduler, not at the GPU being slow. Now we know which half of the map to open.

## 8. L2 · Engine metrics (1:15, starts at 6:10)

**On screen:** Which stage, on average?

Layer two, engine metrics. vLLM exposes 379 Prometheus series. This is the request-anatomy panel from our dashboard, with the real L40S numbers: the average time a request spends in each stage, from vLLM's own histograms. From 1 to 64 concurrent requests, queue time goes from zero to 339 milliseconds and prefill from 24 to 255. That is what the user feels before the first token. Decode grows from 5.2 to 9.8 seconds, shared across more requests. The same story as the client.

[→ reveal] And here metrics paid for themselves. Our concurrency sweep used random prompts. Random prompts should never hit the prefix cache. We had 98 percent hits.

[→ reveal] The random dataset uses a fixed seed. Later runs repeated prompts that earlier runs had already cached. The c=1 numbers are flattered. We kept them, and we marked them, because that is what really happened.

[→ reveal] But metrics are averages. They tell you prefill got slower. They cannot tell you which request, or why. For that, we need traces.

## 9. L3 · Traces (1:20, starts at 7:25)

**On screen:** Which stage, for this request?

Layer three, traces. vLLM 0.32 emits one span per request, called llm_request. The stage timings are attributes on it: queue, prefill, decode, time to first token.

[→ reveal] We send spans to an OpenTelemetry Collector with tail sampling: keep anything slower than 2 seconds, every error, and 1 percent of the rest. Then Jaeger.

[→ reveal] The median request: no queue, a third of a second of prefill, 8.6 seconds of decode.

[→ reveal] The p99: 1.8 seconds in the queue. Prefill barely moved. So our 2.3-second first token was a request waiting for a slot, not a slow GPU. That is the answer to the incident on slide three. The fix is capacity or admission control, not kernels.

[→ reveal] And tracing costs almost nothing: 922 tokens per second with tracing, 925 without. Leave it on.

## 10. L4 · GPU counters (1:20, starts at 8:45)

**On screen:** "GPU util" is not work.

Layer four. Remember the green GPU utilization tile? This is real DCGM data from the L40S, sampled every 500 milliseconds: concurrency 1, 8, 32 and 64, one after another.

[→ reveal] The green line, GPU util, sits at 100 percent the whole time. The blue line, tensor cores active: at one request, 0.1 percent. At 64, 34 percent.

[→ reveal] GPU util only means some kernel was running. At batch one, decode is memory-bound: it streams all 15 gigabytes of weights for every token. DRAM is 92 percent busy, tensor cores are idle. Batching is what turns those bytes into tokens. If you autoscale on GPU util, you are scaling on the wrong number. Use DCGM profiling fields.

## 11. L5–6 · CPU and kernels (1:10, starts at 10:05)

**On screen:** Python, then kernels.

Layers five and six, the CPU and the kernels.

[→ reveal] py-spy samples Python stacks at 50 hertz and costs 0.3 percent. Here is an honest miss: we let py-spy launch the server, so most samples are startup: loading weights, torch.compile, CUDA graph capture. Lesson: attach to the running process with --pid during the steady state.

[→ reveal] The PyTorch profiler: 94,000 kernels in a 6-second window. 86 percent of GPU time is matrix multiplies, 12 percent attention, everything else under 2 percent. For a 7B model at this batch size, the GPU is doing what it should. Optimization here means fewer bytes per token: quantization, bigger batches.

[→ reveal] The profiler is not free: while the window is open, p99 time per token went up to 68 milliseconds. Open it for seconds, never leave it on.

## 12. L7 · GPU timeline (1:10, starts at 11:15)

**On screen:** What was in each engine step?

Layer seven, the full timeline, with Nsight Systems. The nice surprise: vLLM already names every engine step with NVTX, and the name tells you what was in the batch.

[→ reveal] Each bar is one engine step. Blue steps are decode only, 32 requests, about a millisecond on the CPU side because CUDA graphs replay in one call. Orange steps also carry a chunk of prefill.

[→ reveal] Decode-only steps take about a millisecond. Steps that carry a prefill chunk take over ten times longer. When a long prompt arrives, every running request's next token waits for it. That is where TPOT jitter comes from, and why chunked prefill exists.

[→ reveal] And 98.5 percent of CUDA API time is cudaEventSynchronize: the CPU is waiting for the GPU. Here the GPU is the bottleneck, which is what you want. Next: three cases where it was not.

## 13. Case 1 · Cold cache (1:10, starts at 12:25)

**On screen:** Same prompts. 4.3× slower first token.

Three cases, each found with the tools we just saw. Case one, the cold cache. Sixteen clients, prompts sharing four long prefixes, like a system prompt or a RAG context.

[→ reveal] With prefix caching off: median first token 688 milliseconds, p99 2.5 seconds. Nothing is broken. The GPU is busy. The only signal is the prefix-cache hit counter sitting at zero.

[→ reveal] Turn it on: 158 milliseconds. 4.3 times faster, and 1.8 times the throughput, from the same hardware.

[→ reveal] Why this matters for llm-d: with many pods, the cache only helps if the request lands on the pod that holds the prefix. That is the job of the EPP's prefix scorer. A bad routing decision looks exactly like caching off. So when TTFT jumps after a scale-out, check the hit rate per pod first.

## 14. Case 2 · GPU idle gaps (1:20, starts at 13:35)

**On screen:** The GPU waits for Python.

Case two: the GPU waiting for Python. These are real kernel timelines from the PyTorch profiler, 40 milliseconds each.

[→ reveal] Synchronous scheduling. The CPU only starts preparing the next step when the current one has finished. See the red slivers? Each is the GPU idle. In 6 seconds there were 543 gaps longer than 100 microseconds.

[→ reveal] Async scheduling overlaps the CPU work for step N+1 with the GPU running step N. The gaps vanish. 2 left.

[→ reveal] GPU busy goes from 92.5 to 99.8 percent, time per token improves 6 percent, throughput 4 percent. Turn off CUDA graphs too, and you get 118,000 kernel launches instead of 15,000.

[→ reveal] An honest open question: median TTFT was higher with async. We have not explained it yet. If you know, come find me.

## 15. Case 3 · Preemption (1:20, starts at 14:55)

**On screen:** Median fine. p99 stutters.

Case three, preemption. We shrank the KV cache to 1,024 blocks, room for about 16 full requests, and sent 64 clients.

[→ reveal] The cache fills. When a running request needs one more block and there is none, the scheduler evicts a whole request, frees its blocks, and recomputes it later. That user sees their stream stop mid-sentence.

[→ reveal] With 64 running: 71 preemptions. Median time per token looks fine, 27 milliseconds. p99 is 52. The median hides it completely; only the preemption counter and p99 show it.

[→ reveal] Cap running requests at 16: one preemption, p99 23 milliseconds. But nothing is free: those requests now wait in the queue, so TTFT gets worse. You are choosing which clock pays. Make that choice on purpose, with this counter on your dashboard.

## 16. Playbook (0:50, starts at 16:15)

**On screen:** Cheapest tool first.

Here is the whole talk on one slide.

[→ reveal] Four layers you leave on all the time: the benchmark, engine metrics, traces, DCGM. Together they cost under half a percent, and they tell you which clock, which stage, which request.

[→ reveal] Three profilers you open for seconds, only when the first four point at a stage: py-spy for Python, the PyTorch profiler for kernels and gaps, Nsight for what was in each step.

[→ reveal] Tracing finds the slow stage. Profiling explains it.

## 17. Try it and help (0:50, starts at 17:05)

**On screen:** No GPU? Start anyway.

You do not need a GPU to start. Clone the repo, bring up the observability stack, and run the llm-d inference simulator with the profile we calibrated from these runs. You get the same dashboards.

[→ reveal ×4] And four gaps we hit, which are good first contributions. Span attributes for prefix-cache hits and preemption. A way to jump from a slow trace to a profile. Spans in the simulator. And shared dashboards for llm-d and vLLM.

## 18. Thank you (0:30, starts at 17:55)

That is it. Tracing finds the slow stage, profiling explains it. The data, scripts, dashboards and these slides are on the QR codes. Thank you, happy to take questions.

