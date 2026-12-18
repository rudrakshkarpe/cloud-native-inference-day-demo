# Talk script: Dissecting an Inference Request

Cloud Native Inference Day, New Delhi · Rudraksh Karpe and Satyam Soni · 21 slides, about 21 minutes, 25-minute slot.

This is the spoken script for the deck in `deck/`. Each section matches one slide. Lines in *italics* are cues: what to click or point at. Every number comes from the same data the slides use (`slides/data.js`, generated from `results/`). If a slide changes, change the number here too.

**Speaker split (proposal):** Satyam opens and sets the context (slides 0 to 7). Rudraksh takes the measurements and the three cases (slides 8 to 17). Satyam closes (slides 18 to 20). Swap any section; the handoff lines are marked.

| Part | Slides | Speaker | Time |
|---|---|---|---|
| Opening and speakers | 0–2 | Satyam, Rudraksh | 2:00 |
| The basics | 3–6 | Satyam | 4:25 |
| The incident | 7 | Satyam | 1:00 |
| Method and seven layers | 8–14 | Rudraksh | 7:50 |
| Three cases | 15–17 | Rudraksh | 3:30 |
| Take home and close | 18–20 | Satyam | 2:10 |

---

## 0. Title

**Satyam** · 0:30 · on screen: "Dissecting an inference request." and the seven-layer stack

Hello, everyone.

Today we take one request to a language model and follow it from the gateway down to the GPU kernel.

Every number you will see comes from real runs on one NVIDIA L40S GPU. The raw data is in our repo.

*Click.*

## 1. Rudraksh Karpe

**Rudraksh** · 0:45 · on screen: photo, role, LinkedIn QR

I am Rudraksh. I work on AI inference at Simplismart.

Most of my week goes into one question: a request was slow, where did the time go?

*Click.*

## 2. Satyam Soni

**Satyam** · 0:45 · on screen: photo, role, LinkedIn QR

I am Satyam. I work on developer experience at NitroStack. I am a CNCF and AAIF Ambassador, and a GSoC mentor and contributor.

Rudraksh and I will follow one request from the gateway to the GPU.

*Click.*

## 3. Where we are going

**Satyam** · 0:40 · on screen: five rows: basics, incident, seven layers, three cases, take home

Here is the plan.

We start with the basics, so everyone in the room uses the same words.

Then the incident: one slow request while every dashboard is green.

We follow that request down through seven layers, one tool per layer. We show three cases from real runs. And we end with what to try on Monday.

*Click.*

## 4. What happens after you send a prompt

**Satyam** · 1:15 · on screen: six steps, two GPU steps in blue, three words below

*Point at each card as you name it.*

You send a prompt. It goes to the server as an HTTP request.

A gateway picks which server gets it. In our setup that gateway is llm-d, and the servers are vLLM pods.

On that server, the request waits in line. The scheduler adds it to the next batch when there is room.

Then two GPU phases. Prefill reads the whole prompt in one pass. Decode writes the answer one token per pass, for every request in the batch.

The tokens stream back to you, one at a time.

*Point at the three words.*

Three words we will use all talk. A token is a piece of a word. The KV cache is what the model remembers about the prompt, kept in GPU memory. A batch is a group of requests that share one GPU pass.

*Click.*

## 5. One request, two clocks

**Satyam** · 1:10 · on screen: timeline: prefill 327 ms, send 158 ms, then 255 decode steps

Here is one real request from our runs.

Prefill read all 1,024 prompt tokens in one pass. That took 327 milliseconds. Sending the first token took 158 more. So the user saw the first token at 485 milliseconds.

Then decode: 255 more tokens, 34 milliseconds each. About 8.6 seconds.

That gives us two clocks. Time to first token, TTFT: how long you stare at a blank screen. Time per output token, TPOT: how fast the words come after that.

They break for different reasons. So the first question for any slow request is: which clock is slow?

*Click.*

## 6. Seven layers between a prompt and a kernel

**Satyam** · 1:20 · on screen: architecture: client, llm-d gateway, vLLM pods, L1 to L7 badges

This is the path in our setup.

The client sends an OpenAI-style request. The llm-d gateway is Envoy plus an endpoint picker. The picker scores every vLLM pod by its prefix cache, its KV cache use and its queue length, and sends the request to the best one.

Inside the pod, the API server reads HTTP and turns text into tokens. EngineCore is the scheduler: it decides which requests run in the next step and manages the KV cache. The GPU worker runs the model.

*Point at the L1 to L7 badges.*

Each layer has its own tool. Seven tools, cheapest first: the client benchmark, engine metrics, request traces, GPU counters, Python sampling, kernel profiling, and the full GPU timeline. We use them in that order.

*Click.*

## 7. Every dashboard is green

**Satyam** · 1:00 · on screen: scatter of every request; one blue dot at 2.27 s; six green tiles

Now the incident.

*Point at the dashed line.*

Each dot is one request. Most of them sit on this dashed line: the median, 496 milliseconds. That is what the dashboard shows.

*Point at the blue dot.*

This one is the same size as every other request. 1,024 tokens in, 256 out. It waited 2.27 seconds for its first token.

*Point at the tiles.*

And every dashboard is green. Nothing failed. Throughput is steady. GPU util is 99 percent.

So where did this request wait? The gateway, the queue, prefill, the GPU? Rudraksh will take it from here.

**Handoff to Rudraksh.** *Click.*

## 8. Same GPU, same load, one change per run

**Rudraksh** · 0:50 · on screen: setup on the left, four rules on the right

First, how we measured.

One L40S with 46 gigabytes. Qwen 2.5 7B Instruct. vLLM 0.32. The load is 1,024 tokens in, 256 out, 32 users at a time.

One script, run_all.sh, runs 21 benchmark runs in about 36 minutes.

Four rules. Warm up before every run. Change one flag at a time. Record the GPU in every run. Keep the raw data.

You will see one place where our runs were not independent, and the metrics caught it.

*Click.*

## 9. Layer 1 · Which clock is slow?

**Rudraksh** · 1:00 · on screen: two bar charts: first token and time per token at 1, 8, 32, 64 users

Layer one, the client. We send the same request with 1, 8, 32 and 64 users at once, using vllm bench serve.

*Point left.*

The slowest first token goes from 33 milliseconds to 4.5 seconds. 136 times worse.

*Point right.*

Time per token goes from 20 to 33 milliseconds. 1.6 times.

So the GPU did not get slow at writing. Requests got slow at starting. That points at the line they wait in.

*Click.*

## 10. Layer 2 · Which stage, on average?

**Rudraksh** · 1:10 · on screen: stage chart per user count; prefix-cache hit rate panel

Layer two, engine metrics. vLLM exports hundreds of Prometheus series. The useful ones split a request into queue time, prefill time and decode time.

*Point left.*

As users go up, queue time grows from nothing to most of the wait before the first token. Decode time grows by 1.9 times.

*Point right.*

One honest miss. Random prompts should not hit the prefix cache. We saw 98 percent at one user. The benchmark used a fixed seed, so each run repeated prompts the run before had cached. The metric caught it. We kept the numbers and marked them.

Metrics are averages. They tell you which stage got slower. Not which request, and not why. For that we need traces.

*Click.*

## 11. Layer 3 · Which stage, for this request?

**Rudraksh** · 1:15 · on screen: two trace rows: typical request and slow request

Layer three, traces. vLLM sends one span per request, with how long it waited, how long prefill took and how long decode took. We send them to Jaeger.

*Point at the top row.*

A typical request. No wait. A third of a second of prefill. 8.6 seconds of decode.

*Point at the bottom row.*

Our slow request. It waited 1.8 seconds in line before anything started. Prefill changed by 0.2 seconds.

So here is the answer to the incident. The GPU was fine. The request was waiting for a free slot. The fix is more servers, or turning requests away at the gateway when the queue is full. Not faster kernels.

And tracing costs little: 922 tokens per second with it, 925 without.

*Click.*

## 12. Layer 4 · "GPU util" is not work

**Rudraksh** · 1:15 · on screen: DCGM fields: GPU util vs tensor active vs DRAM active

Layer four, the GPU. Every dashboard shows GPU util. With one user it says 100 percent.

But GPU util means some kernel was running. Nothing more.

DCGM has better fields. Tensor active: how busy the math units are. With one user, 0.1 percent. DRAM active: how busy the memory is. 92 percent.

With one user, each step reads all 15 gigabytes of weights to make one token. The GPU is a memory pump. Put 64 users in the batch and the same read makes 64 tokens. The math units go to 34 percent.

*Click.*

## 13. Layers 5 and 6 · Python and kernels

**Rudraksh** · 1:10 · on screen: py-spy bars on the left; kernel split on the right

Layers five and six.

*Point left.*

py-spy samples Python stacks from outside the process. It cost 0.3 percent of throughput. One honest miss: we started the server under py-spy, so most samples are startup. Attach with --pid during steady load.

*Point right.*

The PyTorch profiler records every CUDA kernel. 94 thousand kernels in six seconds. 86 percent of GPU time is matrix multiplies, 12 percent is attention, the rest is under 2 percent. A language model is matrix multiplies.

It has a cost. With the profiler on, the slowest token gap rose to 68 milliseconds. Open it for seconds. Close it after.

*Click.*

## 14. Layer 7 · What was in each engine step?

**Rudraksh** · 1:10 · on screen: 107 engine steps: short blue bars, a block of tall black bars

Layer seven, the full GPU timeline with Nsight Systems. vLLM names every engine step with NVTX, and the name says what was in the batch.

*Point at the blue bars.*

Each bar is one step. Blue steps are decode for 32 requests. 1.1 milliseconds on the CPU side, because a CUDA graph replays in one call.

*Point at the black bars.*

Black steps carry a chunk of prefill as well. 12.4 milliseconds. More than ten times longer.

When a long prompt arrives, every running request waits for it. That is where time-per-token jitter comes from, and why chunked prefill exists.

And 98.5 percent of CUDA API time is the CPU waiting for the GPU. In this run the GPU is the bottleneck, which is what you want. Next, three cases where it was not.

*Click.*

## 15. Case 1 · Same prompts. 4.3× slower first token.

**Rudraksh** · 1:10 · on screen: off/on bars: first token, throughput, hit rate

Case one, the cold cache. Sixteen clients. Their prompts share four long prefixes, like a system prompt or a RAG context.

Prefix caching off: the median first token is 688 milliseconds, the slowest 2.5 seconds. Nothing is broken and the GPU is busy. One signal shows it: the prefix-cache hit counter sits at zero.

Turn it on: 158 milliseconds. 4.3 times faster, 1.8 times the throughput, on the same hardware.

Why this matters for llm-d: with many pods, the cache helps if the request lands on the pod that holds its prefix. That is the endpoint picker's job. A bad routing decision looks the same as caching off. When first-token time jumps after a scale-out, check the hit rate per pod.

*Click.*

## 16. Case 2 · The GPU waits for Python

**Rudraksh** · 1:10 · on screen: 40 ms of GPU time: blue kernels, black gaps

Case two. This is 40 milliseconds of GPU time. Blue is a kernel running. Black is the GPU doing nothing.

By default, the CPU prepares the next step after the current one ends. The GPU waits for Python. Small gaps, but 543 of them in six seconds.

With async scheduling, the CPU prepares the next step while the GPU runs this one. GPU busy goes from 92.5 to 99.8 percent. Gaps go from 543 to 2. Throughput goes from 891 to 925 tokens per second.

One thing we cannot explain yet: the typical first token got slower with it on. If you know why, come find us.

*Click.*

## 17. Case 3 · The median is fine. The tail stutters.

**Rudraksh** · 1:10 · on screen: KV cache blocks; 64 at once vs 16 at once

Case three. Every running request keeps its past tokens in GPU memory, in the KV cache. We made the cache small on purpose, to see what happens when it fills.

With 64 requests running, vLLM ran out of room 71 times. Each time, it paused a request, threw away its cache, and redid the work when memory freed up. The slowest gap between tokens was 52 milliseconds.

Allow 16 at once: one pause, 23 milliseconds. But requests wait longer to start. The typical first token goes from 23 seconds to 30.

Every choice has a cost. You choose which number pays.

**Handoff to Satyam.** *Click.*

## 18. Cheapest tool first

**Satyam** · 0:50 · on screen: seven rows L1 to L7 with cost labels

So here is the playbook. Seven questions, in order, each with the cheapest tool that answers it.

The first four stay on in production and cost little: the benchmark, engine metrics, traces, and DCGM.

The last three you open on demand, for seconds, when the first four point you at a stage.

Traces find the slow stage. Profilers explain it.

*Click.*

## 19. No GPU? Start with the simulator.

**Satyam** · 0:50 · on screen: terminal commands; four open gaps

You do not need a GPU to start.

Clone the repo. Bring up the observability stack with docker compose. Run the llm-d inference simulator with the profile we calibrated from these runs. You get the same dashboards, with simulated data, labelled as simulated.

Four gaps we hit, which make good first contributions: span attributes for prefix-cache hits and preemption, a link from a slow trace to a profile, spans in the simulator, and shared dashboards for llm-d and vLLM.

*Click.*

## 20. Thank you

**Satyam and Rudraksh** · 0:30 · on screen: "Thank you." and both LinkedIn QR codes

**Satyam:** That is the whole path, from the gateway to the kernel. Traces show where a request waited. Profilers show why.

**Rudraksh:** The code, the data and the simulator are in the repo. Scan the codes to find us on LinkedIn.

**Both:** Questions?

---

## If you run long

Cut in this order. Each cut keeps the story intact.

1. Slide 8, method: say one line, "One GPU, one script, one change per run", and move on. Saves 0:35.
2. Slide 13, Python and kernels: skip py-spy, keep "a language model is matrix multiplies". Saves 0:30.
3. Slide 16, case 2: keep the gap count and the throughput, drop the open question. Saves 0:20.

## Questions you may get

- **Why one GPU?** One GPU keeps every run comparable. The tools and the method are the same on a cluster; llm-d adds the routing layer, which slide 15 covers.
- **Does tracing slow the server?** We measured 922 tokens per second with tracing and 925 without.
- **Why was the slow request slow?** It waited 1.8 seconds in the queue. Prefill and decode were close to normal. The fix is capacity or admission control at the gateway.
- **Can I try this without a GPU?** Yes: slide 19. The simulator profile is in `sim/`.
