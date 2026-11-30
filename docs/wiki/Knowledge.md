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

Night Shift reads the links now, and adds each one as a source. **All knowledge** shows the files.

Night Shift cannot read every link. It cannot read a video, or a page that asks you to sign in. It also cannot read a page that shows its text only in a browser. The row then offers **Let an agent fetch it**, or **Get the transcript** for a video. Turn it on to let an agent fetch it with its own tools. An agent costs money, so it is never on by default.

Some things have no link, such as the meeting notes in your shared drive. To give your agents such a thing, describe where it is. Then turn on **Let an agent fetch this from where it lives**.

## Add a source

A source fills the knowledge from one place, such as a website or a folder of notes. Tell adds a source for each link. To choose every setting of a source yourself, add it on the Sources page. For example, copy the documentation of a tool that your agents use:

1. Open the project, then **Knowledge**.
2. Open the **Knowledge** menu at the top, and choose **Sources**.
3. Choose **Add source**, then **Web pages**.
4. In **Pages**, type the address, for example `https://example.com/docs/`.
5. To copy the pages that it links to as well, turn on **Follow links**.
6. To copy the pages again each day, turn on **Keep it up to date**, and choose a time.
7. Turn on **Sync now**, and choose **Add source**.

Night Shift copies the pages as Markdown files, into a folder of their own. Choose **All knowledge** on the Knowledge page to see them.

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

The page reader reads each web page as text. Choose it on the Sources page, under the list of sources. It holds for every computer of the Space.

- **Night Shift** reads on the computer that syncs. It needs no account.
- **Jina Reader** and **Firecrawl** are services that also read pages that show their text only in a browser. Firecrawl needs a key. Jina Reader reads more pages a minute with a key.

To use Firecrawl:

1. Get a key from Firecrawl.
2. Save it on the **Secrets** page as `FIRECRAWL_API_KEY`.
3. On the Sources page, choose **Firecrawl** as the **Page reader**, then **Save reader**.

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

An agent can propose a short note about the project that helps the next agent, such as "The client writes prices in euros". A proposed note waits for you. No agent reads it until you keep it.

Each agent step that reads the knowledge gets the notes that you kept before it starts, and follows them. A note can hold for the whole project, for one flow, or for one step of a flow. An agent proposes a note in a run. When you keep it, the note holds for the flow of that run. So the agents of your other flows do not get it. A note that you write holds for the whole project.

A step gets at most 12 notes. The order is: the notes for that step, then for its flow, then for the project, the newest first. So keep each note short. The older notes stay in the knowledge, where an agent can still find them with a search. A step whose **Knowledge** is **Never** gets no notes. A step with **Only some folders** gets them only when you pick the `learnings/accepted` folder.

**Learnings to check** on the Knowledge page shows one note at a time. **Applies to** on the note shows where it holds. To keep it for another flow, another step or the whole project, choose that there before you answer. The bar at the bottom of the page shows how many are left, and the answers:

- **True** keeps the note. Agents get it from their next step.
- **Not true** deletes it.
- **Change it** puts the note in the box. Write it as it should be, and press Enter. Your note takes the place of the old one.
- **Later** shows the note again after the others.

A note can be close to a note that you kept before. Then the page shows both, and asks which is right: **Both are right**, **Only the kept one**, or **Change it**.

A note can also propose a change to a note that you kept. The page then shows the kept note, and the button says what happens:

- **Replace note** keeps the new note and retires the old one. **Keep old note** deletes the new note.
- **Retire note** retires the kept note. The page shows the reason. **Keep note** leaves the kept note as it is.

When a flow or a step of a note no longer exists, the page says so. Choose where the note applies, then keep it.

When you tell a note, **Applies to** under the box sets where it holds. It starts at the whole project.

Night Shift saves each answer at once. To keep or delete all the notes of one step together, open the **Review** page from the **Knowledge** menu. There the keys are K, D, and S.

The starter flow `review-learnings` asks you the same in a Gate. Schedule it to check the notes once a week. A note that changes a note you kept stays after **Keep** there. Decide it on the Knowledge page.

### Kept notes

To see the notes that your agents get, open the **Knowledge** menu at the top, and choose **Kept notes**. The page groups the notes by where they apply: the whole project, a flow, or a step. Each note shows who kept or told it, and how many steps got it in the last 30 days.

A note also has one line for each flow that got it. The line counts the runs of that flow since the first run that got the note. It compares them with the 10 runs before it:

- "nightly: 8 of 10 runs finished since this note. Before: 5 of 10."
- "nightly: too few runs to compare. 2 since this note, 10 before." Night Shift compares only when each side has 3 runs or more.

**Flow changed too** means that you also changed the flow in that time. Then the difference can come from your change, not from the note. The numbers do not say that a note is right or wrong. You decide whether to keep it, change it or retire it.

The timeline of a flow on the project page also shows the first run that got each kept note. A second table under **Before and after** compares the runs before and since the note.

A step gets at most 12 notes. The notes for the step come first, then the notes that helped. So retire a note that is no longer true:

1. Find the note on the **Kept notes** page.
2. Choose **Retire note**.

Agents no longer get a retired note. Night Shift does not delete it. To get it back, choose **Retired notes**, then **Restore note**.

To change where a note applies, choose **Move note**, then choose the whole project, a flow or a step.

A label marks a note to look at again:

| Label | Means | Do this |
| --- | --- | --- |
| **Reaches no step** | Its flow or its step no longer exists. | Move the note, or retire it. |
| **Left out** | Other notes took its place every time in the last 30 days. | Retire the notes that you no longer need. |
| **Not used** | No step ran where the note applies in the last 30 days. | Keep it, move it or retire it. |

The Knowledge page shows how many notes have a label, on the **Kept notes** button.

### Notes from runs

Night Shift also checks a run that needed a fix or your answer. For example, a step failed and a later try worked, or you answered a Gate and wrote why. It also reads the last runs of the same flow. So it sees a step that fails night after night. It also sees a Gate where you give the same answer each time. For such a Gate it proposes a note that states your rule. It never proposes that an agent answers the Gate for you.

The **Learner** then proposes at most five notes. When a run shows that a note that you kept is wrong, it can propose to replace or retire it. Each note links to its run. A run that went well costs nothing.

To choose how a project learns, open **Review** and set **Learn from runs**. **Automatic**: Night Shift tries a note in the next runs, and only the notes that need you wait. **Ask me**: each note waits for you. **Off**: Night Shift learns nothing from runs. This holds for every computer of the Space.

In **Automatic**, Night Shift ends each trial itself:

- It retires a note when the agents of 2 runs report that the note is wrong.
- It retires a note when the runs of the flow go worse with it: fewer runs finish, or you step in more often.
- Else it keeps the note after 5 runs that got it, or after 14 days.

Few runs give weak numbers. So Night Shift keeps a note that does no harm, and does not wait for proof that it helps. It also retires a kept note that it learned when 2 runs report it wrong, or when the note has a label from the table above. It does this once a day at most.

Night Shift never retires a note that you told or changed, or a note that you restored. When agents report such a note wrong, it asks you. Nothing is deleted: to get a note back, choose **Retired notes**, then **Restore note**. To choose which agent or model writes them, see [Night Shift's agents](Agents-and-profiles.md#night-shifts-agents).

## Search

**Ask** on the Knowledge page and the search on the Files page find a file by its words. When Ollama runs, search also finds a section by its meaning. So a question in other words finds the answer too. Your agents use the same search.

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
