# Energy and cleaner hours: product decisions

This page holds the decisions about cleaner hours, the energy of a run, how Night Shift shows
energy, and a start that waits for a cleaner hour. The research is in
`docs/research/energy-metric-2026-12.md`. The design is the frame "Energy · clean power" in
`design/nightshift.pen`.

## PD 55. A cleaner hour is relative to its day and its country

Decided 2026-12-03 by the owner. Built.

1. **A cleaner hour is in the top third of its day.** Night Shift ranks the hours of one
   local day by the forecast share of sun and wind in the grid of one country. The 8 hours
   with the highest share are cleaner hours. An hour that ties with the eighth is a cleaner
   hour too.
2. **A day needs a forecast for at least 12 of its hours.** With fewer hours, each hour of
   that day is "not known".
3. **The grid data comes from Energy-Charts of Fraunhofer ISE.** It covers some countries
   in Europe. In another country, each hour is "not known". Each screen that shows the data names
   the source, as its licence (CC BY 4.0) asks.
4. **Each computer has a country.** Night Shift guesses it from the time zone of the
   computer. It asks the person when the time zone is UTC, when it maps to more than one
   grid zone, or when the grid zone has no data. The person confirms the guess one time and
   can change it in Settings. Night Shift does no IP lookup.
5. **A run counts by the country of the computer that starts it.** A run on the Host uses the
   country of the Host. A step on a vendor model does not change this: the model runs
   elsewhere, but the computer that starts the run still runs.
6. **The fact is kept when the run starts.** Night Shift records the country, the forecast
   share and whether the hour was cleaner. A later forecast does not change it.
7. **The words are "cleaner", never "clean".** Night Shift shows the forecast and the choice.
   It makes no claim about the footprint of a person, a flow or a run:
   - It never adds up "CO2 saved".
   - It never gives a flow or a run a green label. A leaf icon with plain text is allowed.
   - A share names what it counts: "82% in cleaner hours".
   - It names a country, never a city.
   - The hover says one time that the forecast is for the grid of a whole country. It says
     nothing about a person's own power contract or a provider's datacentre.

Later: a person can ask for an absolute limit ("only when the forecast share is at least
40%"). The rule of item 1 is one rule of more that can come.

## PD 56. Energy is measured, reported or an estimate

Decided 2026-12-03 by the owner. Built. A person sets the size or an own figure of a model on the page of its harness. This changes the advice of the research, which
was "not known" for a vendor model.

1. **Three kinds, never mixed silently.**
   - **Measured:** this computer read its own power use while a local model worked.
   - **Reported:** a provider returned the energy of a request.
   - **Estimate:** the tokens of a step times an average for the size of its model.
2. **A total names its parts.** A total that holds an estimate is an estimate. Its hover
   splits it into its kinds.
3. **The estimate.** Output tokens times the average of the model size, per 1,000 output
   tokens. Input tokens count at 1/20 of an output token, cached input at 1/100. Thinking
   tokens count as output.

   | Size | Wh per 1,000 output tokens | Studies say |
   | --- | --- | --- |
   | Large | 1.5 | 0.5 – 4 |
   | Mid-size | 0.5 | 0.1 – 2 |
   | Small | 0.15 | 0.05 – 0.5 |

4. **Night Shift picks the size from the model name.** It ships a list of name patterns, for
   example `claude-opus-*` is Large and `*-haiku-*` is Small. A model that matches no pattern
   has no estimate: its energy is "not known" until the person picks a size.
5. **The person can change each figure.** In Settings, the average of each size and the two
   input ratios. On a model of a harness, the size or an own figure in Wh per 1,000 output
   tokens. Every profile with that model uses it. A profile names one model, so a figure per
   model is a figure per profile. A changed figure shows "yours". "Reset to the published figures" brings the starting figures back.
6. **A change of a figure changes the history too.** An estimate is computed when a screen
   shows it, from the tokens of the run. A measured or a reported figure does not change.
7. **The energy of this computer is measured.** Night Shift reads the processes it runs: the
   daemon and every process under it (agents, commands, browsers). Changed 2026-12-03 by the
   owner, from the battery counter to the processes of Night Shift.
   - A Mac counts the energy of each process (`proc_pid_rusage`, no extra rights).
   - Linux gives CPU time only. Night Shift multiplies it by the watts of a busy core, a
     setting (default 8 W). That part is an estimate.
   - A step gets the work of its own processes. The work of Night Shift itself goes to a
     step only when it runs alone (ADR 79).
   - A process that ends between two readings (every 15 seconds) counts by the CPU time that
     its parent gets back from the computer. On a Mac, that time counts at the energy per CPU
     time of the same reading. Added 2026-12-03.
   - Not counted: a model that runs as its own app (Ollama), a container.
8. **An estimate never decides how predictable a flow is.** An estimate follows the tokens,
   so it moves with them. Only a measured or a reported energy counts in Steady, Varies and
   Hard to predict.
9. **An estimate always shows ≈.** It has the Estimate badge where there is room, and the
   range from the studies in its hover. A measured figure has no ≈.

## PD 57. Energy leads with a comparison, and the figure is always one step away

Decided 2026-12-03 by the owner. Built. The leaf compares the last 30 runs of the flow; a good outcome is a step that did not end in an error, a stop or an interruption.

A Wh or a kWh means little to a person, compared to money or time. Each place that shows
energy leads with a comparison that the person can read at once. The figure in Wh stays on
the second line or in the hover. Night Shift never hides it.

| Place | It leads with | The figure |
| --- | --- | --- |
| A flow row, third line of Predictability | The strip, and the usual figure, ≈ in amber (changed 2026-12-16, pen frame "Chosen · A + E + summary hover") | The hover table |
| The Predictability hover | The table: usual, most runs, most, then the estimate line (changed 2026-12-16) | The table |
| Spend, the energy of a flow | The figure, ≈ in amber (changed 2026-12-16, pen frame "Spend · money and energy") | First line, the share in cleaner hours under it |
| A way to save | The figure, next to the money and the run time (changed 2026-12-16) | The item |
| A run that ended | "typical energy" | The run page |
| The profile picker | A grade from A to D | Second line, in Wh per 1,000 output tokens |

1. **Typical.** A run is typical when its energy is within 20% of the median of the finished
   runs of its flow. Outside that, it says how much more or less, in whole percent
   ("38% more"). Only a run 50% or more above the median gets a colour, the amber of an
   estimate. A run below gets no colour. A flow needs 5 finished runs with a known energy before it says
   "Typical".
2. **The usual range.** The lowest and the highest total of the last 3 weeks, or of the
   last 3 months for a month. The period says "within your usual range", "above your usual
   range" or "below your usual range".
3. **A share.** The energy of a flow or of a way to save, as a part of the energy of all
   flows in the period, in whole percent.
4. **A grade.** From the Wh per 1,000 output tokens of the profile: A to 0.15, B to 0.5,
   C to 1.0, D above that. The grade follows the figures of PD 56, so a change of a figure
   can change the grade. The colours of the grades come from the theme, not from the amber
   or the red of a warning.
5. **A leaf in the profile picker.** A profile gets a leaf only when it did as well on this
   step: at least 5 runs of the step on each of the two profiles, and an outcome as good as
   the current profile. The line says what it saves: "≈ 66% less energy, approved in 10 of
   10 runs". Without those runs, the picker shows the grade only.

## PD 58. A start can wait for a cleaner hour, and it says why it waits

Decided 2026-12-03 by the owner. Built. A start held on a Device shows on the phone only through the Host.

1. **A schedule can wait up to a set time.** "Wait for a cleaner hour" and "Wait up to"
   (default 6 hours) work for both kinds of schedule: at set times and when a webhook
   arrives. The wait counts from the time the schedule was due.
2. **Night Shift picks the hour.** It picks the hour in the wait with the highest share,
   the earliest one on a tie. When the due hour is that hour, the run starts at once. An
   hour without a forecast yet counts with its usual share of the past ten years (changed
   2026-12-17: before, only hours with a forecast counted).
3. **The wait never goes past the Stop Time.** A schedule with a Stop Time waits at most
   until that time.
4. **No grid data means no wait.** When the country is not known, or neither the forecast
   nor the past years have an hour in the wait, the run starts at its time. A webhook is
   never dropped.
5. **Quick run can wait too.** "When it starts" has "In a cleaner hour" (the default since
   2026-12-16, with Start by 07:00) and Now. The Start button says when: "Start about 03:00".
6. **A wait is a held start, not a run.** It has a reason that the person reads: "Waits for
   a cleaner hour". It shows when the run starts and the latest time it can start. It has
   "Start now" on the web and on the phone. A held start never fails.
7. **Every computer of the Space can hold a start.** The Host holds the starts of
   schedules (ADR 15). A Quick run on a Device holds its start on that Device and uses the
   country of that Device. When the Device is asleep at the hour, the run order of ADR 17
   applies.
8. **Every wait is one held start.** A schedule at set times, a webhook, Run and Quick run
   all hold their start the same way. Everyone in the Space sees a schedule that waits, on
   each computer and on the phone. **Run now** removes the waiting start and starts the run.
9. **A Device sees the starts that wait on its Host.** The Runs page of a project lists the
   held starts of this computer and of the Host of the Space. **Start now** and **Remove**
   act on the computer that holds the start. This raised `PROTOCOL_VERSION` to 7 (ADR 45):
   a Device and its Host update together.
10. **A setting turns it on for new schedules.** "Wait for a cleaner hour" in Settings,
   off by default, turns the switch on in each new schedule. A person can still turn it off
   per schedule.
11. **The forecast shows against the past.** The chart shows the next 24 hours, from just
   before the start. Each bar has the usual share of that hour in the same two weeks of
   the ten years before, and the range of most of those nights. One sentence says if the
   picked hour is windier, sunnier or less clean than usual. The past comes from
   Energy-Charts once and stays saved. Without it, the chart shows the forecast only.
   A start that is too far ahead for a forecast shows the usual shares only, and waits for
   the hour of the wait that was usually the cleanest.
12. **Each schedule shows its next start.** On the Flows page, a schedule at set times shows
   a small chart of the hours around its next start. One line says how much sun and wind
   that hour usually has, and which hour usually has more.
13. **A waiting start follows the newest forecast.** The computer that holds a start
   picks its hour again every 30 seconds, from now until the latest time. When a newer
   forecast, or a forecast for an hour that only had its usual share, shows a better
   hour, the start moves to it. When the current hour became the best, the run starts at
   once. Added 2026-12-17.
