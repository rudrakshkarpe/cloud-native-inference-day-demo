# Dissecting an Inference Request: speaker notes (deck/)

Cloud Native Inference Day, New Delhi. 25 minute slot. Planned talk time: 20:55, which leaves time for questions.

Generated from deck/slides.js by make-notes.js. Numbers come from slides/data.js.

## 00. Dissecting an inference request (0:30, starts at 0:00)

Good morning. Today we take one request to a language model and follow it from the gateway down to the GPU kernel. Every number on these slides comes from real runs on one L40S GPU, and the raw data is in the repo.

## 01. Rudraksh Karpe (0:45, starts at 0:30)

I am Rudraksh. I work on inference at Simplismart, so most of my week goes into one question: a request was slow, where did the time go?

## 02. Satyam Soni (0:45, starts at 1:15)

I am Satyam. I work on developer experience at NitroStack. I am a CNCF and AAIF Ambassador, and a GSoC mentor and contributor. With Rudraksh, I will follow one request from the gateway to the GPU.

## 03. Where we are going. (0:40, starts at 2:00)

**The plan**

The plan. The basics, so everyone in the room uses the same words. The incident: one slow request while every dashboard is green.

We follow that request down through seven layers, one tool each. Three cases from real runs. And at the end, what to try first on Monday.

## 04. What happens after you send a prompt. (1:15, starts at 2:40)

**The basics**

Before the incident, the basics. After you send a prompt, it goes to the server as an HTTP request. A gateway, llm-d in our setup, picks which vLLM server gets it.

On that server it waits in line until the scheduler has room in the next batch. Two GPU phases follow. Prefill reads the whole prompt in one pass. Decode writes the answer one token at a time, and it does that for every request in the batch in the same pass.

Three words we will use all talk. A token is a piece of a word. The KV cache is what the model remembers about the prompt, kept in GPU memory. A batch is a group of requests that share one GPU pass.

## 05. One request, two clocks. (1:10, starts at 3:55)

**The basics**

A model answers in two phases. Prefill: it reads all 1,024 prompt tokens at once, in one pass. In this request that took 327 milliseconds. The server sends the first token: 158 more.

Decode: it writes one token per pass. 255 more passes, 34 milliseconds each, about 8.6 seconds.

So we get two numbers. Time to first token: how long you wait for anything. Time per output token: how fast the text comes after that. They break for different reasons, so the first question is: which one is slow?

## 06. Seven layers between a prompt and a kernel. (1:20, starts at 5:05)

**The basics**

This is the path. The client sends an OpenAI-style request. The llm-d gateway is Envoy plus an endpoint picker. The picker scores every vLLM pod by its prefix cache, KV cache use and queue length, and sends the request to the best one.

Inside the pod, the API server reads HTTP and tokenizes. EngineCore schedules: it decides which requests run in the next step and manages the KV cache. The GPU worker runs the model.

Along the bottom: seven places to look, cheapest first. Client benchmark, engine metrics, traces, GPU counters, Python sampling, kernel profiling, and the full GPU timeline. We will use them in that order.

## 07. Every dashboard is green. (1:00, starts at 6:25)

**The incident**

Each dot is one request. Most sit on the dashed line, the median. One request, same size as the rest, sits at 4.6 times the median.

The incident. Every dashboard is green. Nothing failed, throughput is steady, the median first token is half a second, the GPU is at 99 percent.

And yet one request, same size as every other, waited 2.27 seconds before the user saw anything. Where did it wait? The gateway, the queue, prefill, the GPU? That is what we answer today, one layer at a time.

## 08. Same GPU, same load, one change per run. (0:50, starts at 7:25)

**Method**

The setup. One L40S, Qwen 2.5 7B, vLLM 0.32. One script runs 21 benchmark runs in about 36 minutes, with DCGM recording the GPU every half second.

Four rules. Warm up before every measured run. Change one flag at a time. Record GPU counters on every run. Keep the raw data. You will see one place where our runs were not independent, and the metrics caught it.

## 09. Which clock is slow? (1:00, starts at 8:15)

**Layer 1 · Client**

First stop, the client. We send the same request with 1, 8, 32 and 64 users at once, using vllm bench serve.

Left: the slowest first token goes from 33 milliseconds to 4.5 seconds. 136 times worse. Right: time per token goes from 20 to 33 milliseconds. 1.6 times.

So the GPU did not get slow at writing. Requests got slow at starting. That points at waiting in line.

## 10. Which stage, on average? (1:10, starts at 9:15)

**Layer 2 · Engine metrics**

Layer two, engine metrics. vLLM exports hundreds of Prometheus series. The useful ones split a request into queue, prefill and decode time.

Left: as users go up, queue time grows from nothing to most of the wait before the first token. Decode time grows by 1.9×.

Right: one honest miss. Random prompts should not hit the prefix cache, but we saw 98 percent at one user. The benchmark used a fixed seed, so each run repeated prompts that the run before had cached. The metric caught it. We kept the numbers and marked them.

Metrics are averages. They tell you prefill got slower. Not which request, and not why. For that we need traces.

## 11. Which stage, for this request? (1:15, starts at 10:25)

**Layer 3 · Traces**

Second stop, the server. vLLM can send a trace for each request: one record with how long it waited, how long prefill took, how long decode took. We send these to Jaeger.

Top row is a typical request. No wait, a third of a second of prefill, 8.6 seconds of decode. Bottom row is the slow one. It waited 1.8 seconds before anything started. Prefill changed by 0.2 seconds.

So the answer to our question: the slow request was waiting for a free slot. The fix is capacity, or saying no earlier. Not kernels.

And tracing costs little. 922 tokens per second with it, 925 without.

## 12. "GPU util" is not work. (1:15, starts at 11:40)

**Layer 4 · GPU counters**

Third stop, the GPU itself. Every dashboard shows GPU util. With one user it says 100 percent.

But GPU util means some kernel was running. Nothing more. The DCGM exporter has better fields. Tensor active: how busy the math units are. With one user: 0.1 percent. DRAM active: how busy the memory is. 92 percent.

With one user, each step reads all 15 gigabytes of weights to make one token. The GPU is a memory pump. Put 64 users in the batch and the same read makes 64 tokens. Math units go to 34 percent.

## 13. Python and kernels. (1:10, starts at 12:55)

**Layers 5 and 6 · CPU and kernels**

Layers five and six. py-spy samples Python stacks from outside the process. Cost: 0.3 percent throughput. One honest miss: we launched the server under py-spy, so most samples are startup and compilation. Attach with --pid during steady load.

The PyTorch profiler records every CUDA kernel. 94 thousand in six seconds. 86 percent of GPU time is matrix multiplies, 12 percent attention, everything else under 2 percent. A language model is matrix multiplies.

It is not free. While the window was open, the slowest token gap went to 68 milliseconds. Seconds, not hours.

## 14. What was in each engine step? (1:10, starts at 14:05)

**Layer 7 · GPU timeline**

Layer seven, the full GPU timeline with Nsight Systems. vLLM names every engine step with NVTX, and the name says what was in the batch.

Each bar is one step. Blue steps are decode, 32 requests, about a millisecond on the CPU side because a CUDA graph replays in one call. Black steps carry decodes plus a chunk of prefill, and take over ten times longer.

When a long prompt arrives, every running request waits for it. That is where time-per-token jitter comes from, and why chunked prefill exists.

And 98.5 percent of CUDA API time is the CPU waiting for the GPU. In this run the GPU is the bottleneck, which is what you want. Next: three cases where it was not.

## 15. Same prompts. 4.3× slower first token. (1:10, starts at 15:15)

**Case 1 · Cold cache**

Three cases, each found with the tools we saw. Case one, the cold cache. Sixteen clients, prompts that share four long prefixes, like a system prompt or a RAG context.

Prefix caching off: median first token 688 milliseconds, slowest 2.5 seconds. Nothing is broken and the GPU is busy. One signal shows it: the prefix-cache hit counter at zero.

Turn it on: 158 milliseconds. 4.3 times faster, 1.8 times the throughput, same hardware.

Why this matters for llm-d: with many pods, the cache helps if the request lands on the pod that holds the prefix. That is the endpoint picker's job. A bad routing decision looks the same as caching off. When first-token time jumps after a scale-out, check the hit rate per pod first.

## 16. The GPU waits for Python. (1:10, starts at 16:25)

**Case 2 · GPU idle gaps**

Zoom into 40 milliseconds of GPU time. Blue is a kernel running. Black is the GPU idle.

By default, the CPU prepares step two after step one ends. The GPU waits for Python. Small gaps, but 543 of them in six seconds.

With async scheduling, the CPU prepares the next step while the GPU is busy. GPU busy goes from 92.5 to 99.8 percent. Gaps: 543 to 2. Throughput: 891 to 925 tokens per second.

One thing we cannot explain yet: the typical first token got slower with it on. If you know why, come find us.

## 17. The median is fine. The tail stutters. (1:10, starts at 17:35)

**Case 3 · Preemption**

Last stop. Every running request keeps the keys and values for its past tokens in GPU memory. That is the KV cache. We made it small on purpose to see what happens when it fills.

With 64 requests running, vLLM ran out of room 71 times. Each time it paused a request, threw away its cache, and redid the work when memory freed up. The slowest gap between tokens: 52 milliseconds.

Allow 16 at once: 1 pause, 23 milliseconds. But requests wait longer to start, 23 seconds becomes 30.

Every choice has a cost. You choose which number pays.

## 18. Cheapest tool first. (0:50, starts at 18:45)

**Playbook**

So, the playbook. Seven questions, in order, each with the cheapest tool that answers it.

The first four are always on and cost little: the benchmark, engine metrics, traces at about a quarter of a percent, and DCGM. Keep them on in production.

The last three you open for seconds, when the first four point you at a stage. Tracing finds the slow stage. Profiling explains it.

## 19. No GPU? Start with the simulator. (0:50, starts at 19:35)

**Take home**

You do not need a GPU to start. Clone the repo, bring up the observability stack, and run the llm-d inference simulator with the profile we calibrated from these runs. Same dashboards, simulated data, and it says so.

Four gaps we hit, which are good first contributions: span attributes for prefix-cache hits and preemption, a link from a slow trace to a profile, spans in the simulator, and shared dashboards for llm-d and vLLM.

## 20. Thank you (0:30, starts at 20:25)

That is the whole path. Traces show where a request waited. Profilers show why.

The code, the data and a simulator for people without a GPU are in the repo. Scan the codes to find us on LinkedIn. Questions?
