# Energy as a third measure of a run

**Status (2026-12-02):** Research and two small experiments. Nothing is decided and nothing is built. No product code, ADR or PD exists for this subject.

On 2026-12-01 the owner and Claude Code looked at one question: can Night Shift show the energy of a run next to its time and its Cost, without a guess? This record keeps the question, the findings, the two experiments and the open points. It is also the handoff for the session that continues the work.

## 1. The question

Night Shift shows the time and the Cost of a run, and how steady each one is (the Spend page, the glossary entries Cost and Spend). The owner asked three things:

1. Can energy be a realistic third measure?
2. How do we measure it without a lie or a large estimate? The work runs on a Mac and on home servers, often in Docker. Some work goes to a vendor model through an agent CLI.
3. Can a run start when the power is clean or cheap?

The owner gave two inputs:

- A design note, "Schedule when clean & cheap": <https://pad.switchcraft.club/s/NdBW_XjjyE>. It asks for plain words ("clean", "cheap") and no kWh or CO2 units. It asks for a small prompt on the Run button. It assumes that the location of the model is known.
- A Pencil design file, "nightshift-run-scheduling-panel", that the owner keeps outside the repository. It has a Run popover with "Schedule for later" as the recommended choice. It has a panel with Cleanest, Balanced and Cheapest, bars for 24 hours, and windows that show "% clean" and a price in euros. It also has a weather variant.

## 2. What we found

### Energy is honest in three forms

| Kind of run | What Night Shift can show | Where it comes from |
|---|---|---|
| A local model on a computer that reports its power | The energy that the computer used | Measured |
| A provider that returns the energy of each request | The energy, and the grid zone of the provider | Reported |
| Any run where the location is known | The renewable share of the grid at that hour | Published (Energy-Charts) |
| Claude, OpenAI, Gemini | Tokens only. The energy is not known. | No honest source exists |

- **A vendor model gives no energy figure.** Anthropic publishes no figure per token or per request. The location of the work is not known.
- **An estimate from tokens adds nothing.** It uses the same inputs as Cost, so it moves with Cost.
- **The public estimates disagree by more than ten times.** One calculator gives 1.8 to 7 Wh for a reply of 50 tokens. Google measured 0.24 Wh for a median Gemini prompt in production.
- **The shape follows Cost.** Cost is reported, estimated or not known. Energy is measured, reported or not known. A total leaves out what is not known.
- **Report per night and per computer first.** A split of the energy of one computer between runs that overlap, or between containers, is an estimate again.
- **Scheduling does not need an energy figure.** It needs the grid forecast and a known location.
- **Most runs use a vendor model today.** On the first day, the measure reads "not known" for most runs.

### What in the design does not hold

- **A price per window.** The price of a token does not change by the hour. The electricity for the measured local run cost €0.0004.
- **"% clean" for a run on a vendor model.** The location of the datacentre is not known.
- **"Saves 0.4 kg CO2e".** The measurement points to a much smaller figure for one run.

### A possible shape

The owner has not decided this.

1. A schedule and the Run button accept a flexible start ("any time before 07:00"). The Host picks the time, because the Host already starts every schedule (ADR 15).
2. Each Device and each self-hosted model has a grid zone. A person sets it one time.
3. Night Shift shows "clean" only where it knows the location.
4. The Spend page shows a share ("64% of your runs ran in clean hours"). It shows a measured figure only for runs on a local model.

## 3. Experiment 1: the energy of a local model on a Mac

**Setup.** MacBook Pro `Mac16,6` with an M4 Max, macOS 27.2.1, on battery. The model was `qwen2.5:7b` through Ollama. The script ran 5 generations in sequence (3,708 tokens, 173 seconds), with an idle period before and after.

**Source.** The command below gives the property `PowerTelemetryData`. It needs no `sudo`.

```sh
ioreg -r -n AppleSmartBattery -w0
```

- `AccumulatedSystemLoad` is a sum of one reading per second, in mW. `SystemLoadAccumulatorCount` is the number of readings. The difference between two reads is thus the energy in mJ.
- The value refreshes about one time per 60 seconds. A run of some minutes measures well. A step of some seconds does not.
- `SystemLoad` is the power that the computer uses. `SystemPowerIn` is the power from the wall and includes the charge of the battery. It reads 0 on battery.
- Apple does not document these keys, so a macOS release can break them. A Mac without a battery is not tested.

**Result.**

| Phase | Average power | Energy |
|---|---|---|
| Idle before | 11.5 W | |
| Generation | 32.4 W | 1.62 Wh for the whole computer |
| Idle after | 19.3 W | |

- Above idle, the generation used 0.85 to 1.04 Wh. The figure depends on which idle period you subtract.
- For each 1,000 tokens that is 0.23 to 0.44 Wh.
- The computer stayed warm after the work, and a person used it during the test. Treat "above idle" as a range.

**Not checked.** No wall meter was available. The install of `macmon` for a second reading was not permitted in the session. The `macmon` readme says that macOS 27 broke its source for CPU power without root, and that it uses a workaround.

## 4. Experiment 2: the grid data, with a TanStack Query cache

**Source.** The Energy-Charts API of Fraunhofer ISE (<https://api.energy-charts.info>). It is free and needs no key. The licence is CC BY 4.0, so Night Shift must name the source. The data has one value per 15 minutes. The responses carry no cache headers.

**What works.**

- The `v2/signal` endpoint with `country=nl` gives the renewable share of the load and a traffic light: -1 for congestion, 0 for red, 1 for yellow, 2 for green.
- The `v2/price` endpoint with `bzn=NL` gives the day-ahead price in EUR/MWh.
- Both accept `start` and `end` as a day.

**What does not work or is not clear.**

- The `v2/ren_share_forecast` endpoint returned a 500. The same endpoint without the `v2` prefix worked.
- Past values of the signal differ from the forecast (49.5% against 34.2% at 00:00). Future values are the same. It is likely that real values replace the forecast. This is not confirmed.
- At 10:00 CET the data stopped at midnight, 14 hours ahead. The prices of the next day were not there. A request for the signal of the next day returned 96 points that did not extend the data. We did not test when the next day appears.

**Cache.** The script used `@tanstack/query-core` 5.107.1, the version that the repository installs.

- The key is `["grid", zone, kind, day]`.
- A past day never becomes stale. The current day becomes stale after 15 minutes.
- `dehydrate` writes the cache to a file and `hydrate` reads it at the start.
- 12 reads cost 3 network calls. In a second process, the same 12 reads cost none.
- One point is open: the second process fetched the two keys of the next day again. We did not look for the cause.

**The two experiments together.** The run used 1.62 Wh at 09:57 CET on 2026-12-01. The Dutch grid was then 30.7% renewable (signal 1) at 223 EUR/MWh. The best two hours of that day started at 22:00 with 37.9%. A day in December thus gives little to gain.

## 5. Containers and home servers

- **A container on the Mac sees no power data.** We looked from inside a container on Docker Desktop. It has no power counter of any kind. The reading must come from a process on macOS itself.
- **The Linux home servers are not tested.** The session had no access to them. Home Assistant refused the connection.
- **Three sources are possible on Linux**, the most honest first:
  1. A smart plug with a meter, read through Home Assistant. It gives the wall power of the whole computer.
  2. The energy counters of the CPU (the `powercap` interface of the kernel, root only), mounted read-only in the container.
  3. `nvidia-smi` in the container, for an NVIDIA card.
- **The Host on Dokploy is not checked.** We expect no power reading there.

## 6. Providers that report energy

We read their documents. We did not call them.

- **Neuralwatt** returns an `energy` object with each request: `energy_kwh`, `energy_joules`, how it attributed the energy, and optionally the grid zone and the carbon. It reads the GPU counters only. Its GPUs are in Finland, Germany, France and the United States. See <https://docs.neuralwatt.com/energy-methodology>.
- **GreenPT** says that it puts the energy that the GPU measured in the response. We did not confirm the name of the field. See <https://greenpt.com/sustainability>.
- **Open:** does an agent CLI pass such a field on? A direct call to a model, as a Decision or a Shape node makes, can read it.

## 7. Open points and next steps

1. The owner decides: "not known" for a vendor model (recommended), or a rough figure with a label.
2. Compare the counter of the Mac with a wall meter or with `macmon`. The install needs the approval of the owner.
3. Test one Linux home server: which of the three sources does it offer? This needs SSH, or a Home Assistant that answers.
4. Find when Energy-Charts publishes the next day, and whether the past values of the signal are real values.
5. Call one provider that reports energy, through a custom provider.
6. If the owner wants a build, write a PD in `docs/product/`. Write an ADR only for a new library or a new data contract.

The experiment scripts were in a temporary folder and are not kept. Sections 3 and 4 hold what a person needs to write them again.

**Code that a build touches** (read only in this work):

- `packages/agents/src/pricing/pricing.ts`: `settleCost` and `CostSource`.
- `packages/engine/src/graph/step/cost.ts`
- `packages/engine/src/dashboard/measures/domain/spend.ts` and `packages/engine/src/dashboard/measures/domain/spend-types.ts`
- `packages/engine/src/schedules/`
- `docs/glossary.md` (Cost, Spend) and `docs/steering/DESIGN.md` (Spend, Predictability)

**Skills for the next session:**

- `prototype`: a throwaway "Schedule for later" panel on the Run button.
- `grilling`: test the "not known for a vendor model" decision with the owner.
- `ux-copy` and `ste-writing`: each visible string ("clean", no kWh, no internals).
- `domain-modeling` and `architectural-decision-records`: the glossary words and an ADR, after the owner decides to build.

## Sources

- Google, the environmental impact of AI inference: <https://cloud.google.com/blog/products/infrastructure/measuring-the-environmental-impact-of-ai-inference> and <https://arxiv.org/html/2508.15734v1>
- The range of the EcoLogits calculator for a prompt of 50 tokens: <https://arxiv.org/html/2603.02949v1>
- EcoLogits: <https://github.com/genai-impact/ecologits>
- "How Hungry is AI?": <https://arxiv.org/abs/2505.09598v6>
- No disclosure per prompt from Anthropic: <https://devera.ai/resources/environmental-impact-ai-energy-carbon/>
- The `macmon` readme, the note on macOS 27: <https://raw.githubusercontent.com/vladkens/macmon/main/readme.md>
- Energy per app on macOS: <https://wattmateapp.com/per-app-energy-on-macos>
- The method of Scaleway for its Generative APIs: <https://www.scaleway.com/en/docs/environmental-footprint/additional-content/generative-apis-dedicated-env-footprint/>
- Energy-Charts API: <https://api.energy-charts.info/>
