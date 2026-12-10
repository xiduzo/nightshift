# Knowledge

Knowledge is what your agents read besides the project files: notes, web pages, documentation, work items. Use it to give an agent the background that it needs. Examples are your style guide, a product manual, and the reports of earlier runs.

Each project has its own knowledge. Night Shift keeps it outside the project folder. Every computer of the project's Space sees the same files.

## Ask and tell

Open the project, then **Knowledge**. The page asks: "What should your agents know?" Under the question is one box with two modes.

**Ask** shows what an agent would find. Type a question, for example "When do invoices go out?". The page shows the files that an agent who asks the same reads first. When it finds nothing, choose **Write the answer** to tell it, or **Find it for me** to let an agent look for it once.

**Tell** adds to the knowledge. To tell your agents a fact:

1. Choose **Tell**.
2. Type the fact, for example "Refunds take 14 days.".
3. Press Enter.

Agents read the note from their next run. Night Shift answers under the box with what it saved.

To give your agents a web page, a feed or a file:

1. Choose **Tell**.
2. Paste the link. You can paste more than one, and add words around them.
3. Wait for the row of each link. It shows what Night Shift found there.
4. For a page in a folder of more pages, choose **How much**: just this page, or the pages of its folder.
5. Choose **How often** Night Shift checks it for changes, or **Only now**. Night Shift checks a feed every day, and the rest every week.
6. Press Enter.

Night Shift reads the links now, and adds each one as a source. To see the files, open the **Knowledge** menu at the top, and choose **Look inside**, then **Files**.

Night Shift cannot read every link. It cannot read a video, or a page that asks you to sign in. It also cannot read a page that shows its text only in a browser. The row then offers **Let an agent fetch it**, or **Get the transcript** for a video. Turn it on to let an agent fetch it with its own tools. An agent costs money, so it is never on by default.

Some things have no link, such as the meeting notes in your shared drive. To give your agents such a thing, describe where it is. Then turn on **Let an agent fetch this from where it lives**.

## Add a source

A source fills the knowledge from one place, such as a website or a folder of notes. Tell adds a source for each link. To choose every setting of a source yourself, add it on the Settings page. For example, copy the documentation of a tool that your agents use:

1. Open the project, then **Knowledge**.
2. Open the **Knowledge** menu at the top, and choose **Settings**.
3. Under **Sources**, choose **Add source**, then **Web pages**.
4. In **Pages**, type the address, for example `https://example.com/docs/`.
5. To copy the pages that it links to as well, turn on **Follow links**.
6. To copy the pages again each day, turn on **Keep it up to date**, and choose a time.
7. Turn on **Sync now**, and choose **Add source**.

Night Shift copies the pages as Markdown files, into a folder of their own. To see them, open the **Knowledge** menu, and choose **Look inside**, then **Files**.

## Kinds of sources

| Source | Copies | Needs |
| --- | --- | --- |
| **Web pages** | Web pages, and with **Follow links** a whole part of a site. | Nothing. A key for Firecrawl, if you choose it as the page reader. |
| **Folder on this computer** | A folder of notes outside the project. | Nothing. |
| **Fetched by an agent** | What you describe, such as a page behind a sign-in or the transcript of a video. An agent fetches it with its own tools. | An agent on the computer that fetches it. |
| **Project files** | Files of the project, also files that git ignores, such as private notes. | A project with a folder. |
| **Git repository** | The folders or files that you choose of a repository. | git signed in, for a private repository. |
| **GitHub wiki** | The wiki of a GitHub repository. | git signed in to GitHub, for a private wiki. |
| **Jira** | Jira work items, one file each. | A CLI tool for the Atlassian CLI, signed in, and `jq`. |
| **Confluence** | Confluence pages, one file each. | An Atlassian API token as the secret `CONFLUENCE_API_TOKEN`, and `jq`. |

Each sync replaces what the folder of the source had. So do not edit the copied files by hand. Change the source instead.

### Web pages

With **Follow links** on, three more fields set how much to copy:

- **Only addresses that start with**: the part of the site to copy, one address per line. When it is empty, Night Shift stays in the folder of each page, for example `https://example.com/docs/`.
- **Most pages**: at most 500.
- **Links away**: how far to go from your pages.

Night Shift reads one page at a time, so 100 pages take about 15 minutes. A page that did not change since the last sync keeps its copy. It skips images, PDFs, and the pages that the site asks readers to skip. A page that Night Shift cannot read does not stop the others. A page that left the site leaves the knowledge at the next full sync. When a sync stops at **Most pages**, it removes nothing.

### Page reader

The page reader reads each web page as text. Choose it on the Settings page, under the list of sources. It holds for every computer of the Space.

- **Night Shift** reads on the computer that syncs. It needs no account.
- **Jina Reader** and **Firecrawl** are services that also read pages that show their text only in a browser. Firecrawl needs a key. Jina Reader reads more pages a minute with a key.

To use Firecrawl:

1. Get a key from Firecrawl.
2. Save it on the **Secrets** page as `FIRECRAWL_API_KEY`.
3. On the Settings page, choose **Firecrawl** as the **Page reader**, then **Save reader**.

If you host the service yourself, type its address in **Address**. To keep the key under another name, type that name in **Secret with the key**.

### Git repository

In **Only these paths**, write one pattern per line. A line that starts with `!` leaves those paths out. For example, the Markdown of a documentation site without its archive:

```text
docs/**/*.md
!docs/archive/**
```

Each sync takes the newest version. A file that no longer matches leaves the knowledge.

## What an agent gets

- An agent searches the knowledge itself, and reads what it finds. You do not have to name the files in the prompt.
- An Agent node can list folders of the knowledge. Then that step gets only those folders.
- Grok Build and pi cannot search the knowledge. They still read the project files.

For scripts: every Command step, and every command that an agent runs, finds the knowledge folder in `$NS_KNOWLEDGE`. A flow that writes Markdown files there is a source too. The starter flow `scout-and-pick` does this with its reports.

## Learnings

Night Shift learns from its runs. A learning is a short note about the project that helps the next agent, such as "The client writes prices in euros". You do not have to check each note. Night Shift tries a note, measures it, and keeps or retires it. It asks you only about the exceptions.

### Where notes come from

- **You tell one.** Type a fact in the box on the Knowledge page. Agents get it from their next run.
- **An agent reports one** at the end of its step.
- **Night Shift looks back at a run** that needed a fix or your answer. For example, a step failed and a later try worked, or you answered a Gate and wrote why. It also reads the last runs of the same flow. So it sees a step that fails night after night, and a Gate where you give the same answer each time. It then writes at most five notes. A run that went well costs nothing.

### What Night Shift does with a note

A new note goes **on trial**. The agents of its flow get it in the next runs, with a warning to check it first. Then Night Shift ends the trial itself:

- It retires the note when 2 agents that got it report that it is wrong.
- It keeps the note when an agent that got it reports that it helped, after 5 runs on 2 days or more. The note has then **proved** itself.
- It retires the note when 5 agents that got it report, and none says that it helped.
- It retires the note when the runs of the flow go worse with it over 10 runs: fewer runs finish, or you step in more often.
- When no agent reports on the note, it keeps the note after 10 runs over 7 days. This holds only for a note that names no date, no version and no single item.

A note that tells the state of one day is not a rule. Night Shift does not file such a note, and it does not keep one without proof.

Night Shift also tidies the notes that it learned, once a day at most. It retires a kept note when 2 runs report it wrong, when its flow or its step is gone, or when no step got it for 30 days.

Night Shift never retires a note that you told or changed, or a note that you restored. Nothing is deleted: you can restore each retired note.

Before 10 December 2026, Night Shift retired some kept notes too early. After the update it restores them one time. A restored note shows "Night Shift restored it. A rule retired it too early." When two notes say the same, one stays and the other shows "Another note says the same."

### What you see

Open the project, then **Knowledge**. Under the box, the page shows:

- **What Night Shift learned** in the last 7 days: how many notes it learned and tries, how many proved themselves, how many it restored, and which notes it retired. Each retired note shows why. Notes that say the same as another note show as one count: choose **Open Notes** to see or restore them. Choose **Undo** to give it back to your agents.
- **Needs you**: the notes that wait for your answer. This part shows only when a note waits.
- **On trial now**: the notes that Night Shift tries, with where each one applies and how far its trial is, for example "3 of 5 runs · 1 of 2 days". To end a trial yourself, open the menu on the note, and choose **Keep note** or **Retire note**.

### When a note needs you

Night Shift does not try some notes by itself. The note then says why it waits:

- The run read text from outside the project, such as a web page. A web page can hold text that is wrong, or text that tries to steer your agents.
- The note changes a note that you told. Only you change or retire such a note.
- The note is for the whole project, so the agents of every flow get it.
- The note was on trial when you changed how Night Shift learns.

**Needs you** shows one note at a time. **Applies to** on the note shows where it holds: the whole project, one flow, or one step. To change that, choose another place before you answer. The bar at the bottom of the page has the answers:

- **True** keeps the note. Agents get it from their next step.
- **Not true** deletes it.
- **Change it** puts the note in the box. Write it as it should be, and press Enter. Your note takes the place of the old one.
- **Later** shows the note again after the others.

A note can be close to a note that you kept before. Then the page shows both, and asks which is right: **Both are right**, **Only the kept one**, or **Change it**.

A note can also ask to change a note that you kept. The page then shows the kept note, and the button says what happens:

- **Replace note** keeps the new note and retires the old one. **Keep old note** deletes the new note.
- **Retire note** retires the kept note. The page shows the reason. **Keep note** leaves the kept note as it is.

When a flow or a step of a note no longer exists, the page says so. Choose where the note applies, then keep it.

### Choose how Night Shift learns

1. Open the **Knowledge** menu at the top, and choose **Settings**.
2. Under **How Night Shift learns**, choose one:
   - **Automatic**: Night Shift tries each note, and asks you only about the exceptions. A new project starts with this.
   - **Ask me**: each note waits under **Needs you** until you keep or delete it.
   - **Off**: Night Shift learns nothing from runs.

Your choice holds for every computer of the Space. When you leave **Automatic**, the notes on trial wait for you under **Needs you**.

To choose which agent or model writes the notes, see [Night Shift's agents](Agents-and-profiles.md#night-shifts-agents).

### What a step gets

Each agent step that reads the knowledge gets the notes before it starts. A note can hold for the whole project, for one flow, or for one step of a flow. A note from a run holds for the flow of that run, so the agents of your other flows do not get it. A note that you tell holds for the whole project, unless you choose another place in **Applies to** under the box.

A step gets at most 12 notes. The notes for the step come first, then the notes that helped. So keep each note short. The other notes stay in the knowledge, where an agent can still find them with a search. A step whose **Knowledge** is **Never** gets no notes. A step with **Only some folders** gets them only when you pick the `learnings/accepted` folder.

### Look inside

You do not need these pages for daily work. Use them when you want to see all the details. Open the **Knowledge** menu at the top, and choose **Look inside**. The menu at the top then leads to **Notes**, **Files**, **Questions**, **Map** and **Review**.

**Notes** has three lists: **Kept**, **On trial** and **Retired**. Each list groups the notes by where they apply. A kept note shows who kept or told it, how many steps got it in the last 30 days, and what agents reported about it.

A kept note also has one line for each flow that got it. The line counts the runs of that flow since the first run that got the note. It compares them with the 10 runs before it:

- "nightly: 8 of 10 runs finished since this note. Before: 5 of 10."
- "nightly: too few runs to compare. 2 since this note, 10 before." Night Shift compares only when each side has 3 runs or more.

**Flow changed too** means that you also changed the flow in that time. Then the difference can come from your change, not from the note.

On the Notes page you can also change a note by hand:

- **Retire note**: agents no longer get the note. Night Shift does not delete it.
- **Move note**: choose the whole project, a flow or a step.
- **Keep note**, on a note on trial: the trial ends, and agents keep the note.
- **Restore note**, on a retired note: agents get it again.

A note that you told can show one line that says why to look at it again. For example, its flow no longer exists, or no step got it in the last 30 days. Night Shift does not retire such a note for you. Move it, retire it, or leave it.

**Files** lists every file by folder. Each file shows how often agents found and read it. One line above the list counts how your agents used the files in the last 90 days: how often they searched, how many files they read, and how often they looked in the folder.

**Review** shows the notes of one step together, with the keys K, D and S. It also shows a source that fails, a question that found nothing, and files that no run used.

The starter flow `review-learnings` asks you about the notes that wait in a Gate. Use it with **Ask me**, for example on a schedule once a week. A note that changes a note you kept stays after **Keep** there. Answer it on the Knowledge page.

## Search

**Ask** on the Knowledge page and the search on the Files page find a file by its words. When Ollama runs, search also finds a section by its meaning. So a question in other words finds the answer too. Your agents use the same search. When two files hold nearly the same text, search shows one of them: the newest or the longest. It names the other file under it. Two versions of one file count as one result too. The older version shows on its own only when it holds an answer that the newer one lacks.

Each result shows what an agent gets:

- The text of the section that matches, or an excerpt for a later result.
- How strong the match is: **All words**, **Some words** with the words found, or **By meaning only**. A result with some words can be about another subject.
- The day of the text, and its web address for a page from the web.
- Under it, another section of the same file, and each older version or copy of the file.

To search by meaning on your own computer:

1. Install Ollama from https://ollama.com.
2. Open **Settings**, then **Night Shift's agents**.
3. In the **Search** table, choose **Download** (639 MB).

The Docker image has Ollama inside. A Host starts it, and downloads the model at its first start. The Knowledge page tells you when search by meaning stops.

## The Map

The Map shows the files, the topics that they share, and the links between them. It also shows which files are close in meaning, which questions found them, and which learnings name their topics. Use it to see what your agents know, and where a gap is. Agents do not see the Map.

## Advanced

[docs/knowledge.md](https://github.com/xiduzo/nightshift/blob/main/docs/knowledge.md) tells how the knowledge syncs between computers, how search works, and how Night Shift measures it.

Each source is a flow that runs a kit. You can run the same kits from your own flows:

<!-- generated:knowledge-kits: bun run docs:reference writes this table from the code. Do not edit it here. -->
| Kit | Family | Does | Inputs |
| --- | --- | --- | --- |
| `kit:knowledge/agent` | Do | An agent fetches what you describe with its own tools, as markdown. It replaces what it saved before, and says what it could not reach. | `what`, `folder` |
| `kit:knowledge/confluence` | Do | Copies Confluence pages into the project's knowledge as markdown, one file each. Save an Atlassian API token as the secret CONFLUENCE_API_TOKEN. Needs jq. | `site`, `email`, `pages`, `folder` |
| `kit:knowledge/files` | Do | Copies files of the project into its knowledge, also files that git ignores, such as private notes. It replaces what the folder had. | `from`, `folder` |
| `kit:knowledge/folder` | Do | Copies a folder of this computer into the project's knowledge, such as notes outside the project. It replaces what the folder had. | `path`, `patterns`, `folder` |
| `kit:knowledge/git` | Do | Copies the folders or files you choose of a git repository into the project's knowledge. Each later sync takes the newest version. A private repository needs git signed in. | `repo`, `branch`, `paths`, `folder` |
| `kit:knowledge/github-wiki` | Do | Copies the wiki of a GitHub repository into the project's knowledge, and takes the newest pages on each later sync. A private wiki needs git signed in to GitHub. | `repo`, `folder` |
| `kit:knowledge/jira` | Do | Copies Jira work items into the project's knowledge as markdown, one file each. Needs a CLI tool that runs the Atlassian CLI signed in, and jq. | `keys`, `tool`, `folder` |
| `kit:knowledge/review-learnings` | Decide | Shows what agents proposed to learn about the project, and asks you to keep or delete it. Agents read what you keep. | none |
| `kit:knowledge/web` | Do | Copies web pages into the project's knowledge as markdown. It needs no account. Each page gets a file named after its address. A page that cannot be read does not stop the others. With Follow links, it also copies the pages that they link to. | `urls`, `follow`, `scope`, `limit`, `depth`, `folder` |
<!-- /generated:knowledge-kits -->
