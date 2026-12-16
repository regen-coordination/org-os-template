# Boards

<!-- Written by `npm run gallery:doc` from gallery/boards.yaml and the engine itself. Do not edit by hand: a test holds this file to what that writes. -->

Every kind of board the portals engine draws (30), in five families by the question a reader brings to a page. Each is drawn,
in each of its ways and each of the six looks, by the gallery: `npm run gallery -- --out <an empty folder>`, from an invented
world in which no group, person, funder or amount is real.

A board is **ready** when it draws as said here; **thin** when it draws, but poorly or only one way, and the line under its
name says what; a **stub** when it draws nothing yet, or cannot be built by the portals command yet. A source marked *written*
holds words somebody wrote: a page with such a board is built only with a names list (`--names`).

## Who it is

What the group is, in its own words: written in the portal file.

### What it looks like — `picture` · thin

A picture of the group or its work, with a caption.

> **Thin.** Draws one way only, and the build does not carry the picture into the page's folder: it has to be put there by hand.

- **Reads:** `list`: a picture the portal file names, inside the group's folder.
- **Drawn as:** `picture`. The first is the one a file gets when it names none (`variant:`).
- **A page of its own** (`page: true`): no.
- **In the starters:** none.
- **Never shows:** A picture from another address: a page loads none from outside.

```yaml
boards:
  - kind: picture
    source:
      list:
        - image: pictures/garden.png
          caption: The north beds in spring.
```

### At a glance — `facts`

A few facts about the group at a glance: since when, where, how many.

- **Reads:** `list`: facts written in the portal file; `account` (*written*): one kind of record on the group's own account.
- **Drawn as:** `cards`, `rows`. The first is the one a file gets when it names none (`variant:`).
- **A page of its own** (`page: true`): no.
- **In the starters:** none.
- **Never shows:** A person's name or contact.

```yaml
boards:
  - kind: facts
    source:
      list:
        - title: Since 2019
          text: Gardening on the river bend.
        - title: Forty beds
          text: Shared by the neighbours who tend them.
        - title: Open on Saturdays
          text: Anyone may come and dig.
```

### Standing — `standing`

Where a project stands: an idea, built, in first use, or open to all, with what is now and what is next.

- **Reads:** `development`: the project record in the group's folder: its standing and layer only; `list`: lines written in the portal file.
- **Drawn as:** `standing`. The first is the one a file gets when it names none (`variant:`).
- **A page of its own** (`page: true`): no.
- **In the starters:** `project`.
- **Never shows:** Who holds the work, its dates or its notes: only the standing and the layer leave the record.

```yaml
boards:
  - kind: standing
    source:
      development: tidepool
    today:
      - Two gardens keep their records with it.
    next:
      - A way to share a planting plan.
```

### What it works on — `work`

What the group works on, one card each.

- **Reads:** `list`: lines written in the portal file; `portals`: the group's other portal pages.
- **Drawn as:** `cards`, `rows`. The first is the one a file gets when it names none (`variant:`).
- **A page of its own** (`page: true`): no.
- **In the starters:** none.
- **Never shows:** Anything the file does not say.

```yaml
boards:
  - kind: work
    source:
      list:
        - title: Growing food
          text: Forty beds, shared.
        - title: Keeping seed
          text: Local varieties, swapped each spring.
        - title: Cooking together
          text: With the kitchen next door.
```

### What it gives your group — `offer`

What changes for a group that uses this, in a few cards.

- **Reads:** `list`: lines written in the portal file.
- **Drawn as:** `cards`, `rows`. The first is the one a file gets when it names none (`variant:`).
- **A page of its own** (`page: true`): no.
- **In the starters:** `project`.
- **Never shows:** Anything the file does not say.

```yaml
boards:
  - kind: offer
    heading: What it gives a group
    source:
      list:
        - title: Records the group owns
          text: Plain files, kept where the group keeps them.
        - title: A page from them
          text: Drawn from what the group already keeps.
```

### With the other two — `with` · thin

The group's other portal pages, side by side.

> **Thin.** Its heading, if the file gives none, is still "With the other two", from when it pointed to two other projects.

- **Reads:** `portals`: the other portal files in the group's own folder: title, headline and address.
- **Drawn as:** `cards`, `rows`. The first is the one a file gets when it names none (`variant:`).
- **A page of its own** (`page: true`): no.
- **In the starters:** none.
- **Never shows:** A members' portal: a public page cannot point to one.

```yaml
boards:
  - kind: with
    source:
      portals:
        - tidepool
        - riverbend-library
```

## What it published

Notes, lists and updates, read from where the group published them.

### Collections — `collections`

The subjects a group keeps notes on, the largest first, and a table of every note.

- **Reads:** `account` (*written*): the group's notes on its own account; `library` (*written*): its own library, or a library the network read; `index` (*written*): the network's notes; `shelves` (*written*): notes the portal file points to.
- **Drawn as:** `rows`, `cards`; in the six looks: `tiles`, `grid`, `rows`, `table`. The first is the one a file gets when it names none (`variant:`).
- **A page of its own** (`page: true`): no.
- **In the starters:** `collection`, `group`, `group-account`, `library`, `project`.
- **Never shows:** Notes not marked for public use What a note says: only its title, kind, subject, day and review. A note whose title or links hold a name on the names list: it is left out and counted.

```yaml
boards:
  - kind: collections
    heading: What it knows
    page: true
    source:
      account:
        did: did:plc:riverbendgardens22222222
        subjects: 4
        limit: 3
```

### Notes — `notes`

The newest notes, each with its kind, its publisher and its review.

- **Reads:** `index` (*written*): the network's notes, newest first; `account` (*written*): the group's own notes.
- **Drawn as:** `rows`, `cards`. The first is the one a file gets when it names none (`variant:`).
- **A page of its own** (`page: true`): yes, when it reads more than it draws.
- **In the starters:** `collection`, `group-account`.
- **Never shows:** Notes not marked for public use What a note says: only its title.

```yaml
boards:
  - kind: notes
    source:
      index:
        limit: 6
```

### Published lately — `latest`

What the groups of a network published lately.

- **Reads:** `index` (*written*): the network's notes, newest first.
- **Drawn as:** `rows`, `cards`. The first is the one a file gets when it names none (`variant:`).
- **A page of its own** (`page: true`): yes, when it reads more than it draws.
- **In the starters:** none.
- **Never shows:** Notes not marked for public use A title that states an amount of money, unless it is the group's own.

```yaml
boards:
  - kind: latest
    source:
      index:
        limit: 6
```

### The record — `record`

What the groups posted lately, newest first, with where it was posted.

- **Reads:** `certified` (*written*): the groups' updates on their own accounts, and the newest notes; `shelves` (*written*): notes the portal file points to, newest reading first.
- **Drawn as:** `rows`, `cards`; in the six looks: `stream`, `ledger`. The first is the one a file gets when it names none (`variant:`).
- **A page of its own** (`page: true`): yes, when it reads more than it draws.
- **In the starters:** `network`.
- **Never shows:** What a group wrote in an update Accounts Certified marks as tests

```yaml
boards:
  - kind: record
    source:
      certified:
        show: updates
        limit: 8
        notes: 3
```

### Links — `links`

Pages the group gathered in its reading lists, each with its list.

- **Reads:** `account` (*written*): the reading lists on the group's own account; `list`: links written in the portal file; `members`: the group's members' folder, only in a members' build: a public page shows its lock; `space`: a space under the group's account, read only in a signed-in member's own session: a build shows its lock.
- **Drawn as:** `rows`, `cards`. The first is the one a file gets when it names none (`variant:`).
- **A page of its own** (`page: true`): no.
- **In the starters:** `group-account`, `library`.
- **Never shows:** A list's description or who added a link: only the page's title, its address and the list's name.

```yaml
boards:
  - kind: links
    heading: What it reads
    source:
      account:
        did: did:plc:riverbendgardens22222222
        reads: reading-lists
        limit: 6
```

### Projects — `cards`

Cards: the group's datasets, its projects, or what the file lists.

- **Reads:** `account` (*written*): the datasets the group points to on its own account; `list`: cards written in the portal file; `portals`: the group's other portal pages; `members`: the group's members' folder, only in a members' build: a public page shows its lock; `space`: a space under the group's account, read only in a signed-in member's own session: a build shows its lock.
- **Drawn as:** `cards`, `rows`. The first is the one a file gets when it names none (`variant:`).
- **A page of its own** (`page: true`): no.
- **In the starters:** `group-account`, `library`.
- **Never shows:** A dataset's picture from another address: only one the build copied in.

```yaml
boards:
  - kind: cards
    heading: Datasets
    source:
      account:
        did: did:plc:riverbendgardens22222222
        reads: datasets
        limit: 6
```

### More — `list`

A plain list of what the file names; for members, a lock and one sentence.

- **Reads:** `list`: lines written in the portal file; `members`: the group's members' folder, only in a members' build; `space`: a space under the group's account, read only in a signed-in member's own session: a build shows its lock.
- **Drawn as:** `cards`, `rows`. The first is the one a file gets when it names none (`variant:`).
- **A page of its own** (`page: true`): no.
- **In the starters:** `group`, `library`.
- **Never shows:** Anything of a members' board on a public page: only its lock and sentence.

```yaml
boards:
  - kind: list
    heading: More
    source:
      list:
        - title: The garden's rules
          text: Agreed each spring.
          href: https://riverbend.example/rules
        - title: How a bed is shared
          text: One season at a time.
```

### Cited — `cites` · stub

Which groups' notes cite another's.

> **Stub.** Draws nothing yet: the network's citation records are not read, so the board is always left out of the page.

- **Reads:** `index` (*written*): the network's citation records.
- **Drawn as:** `rows`, `cards`. The first is the one a file gets when it names none (`variant:`).
- **A page of its own** (`page: true`): no.
- **In the starters:** `collection`.
- **Never shows:** Anything yet.

```yaml
boards:
  - kind: cites
    source:
      index:
        subject: soil
```

### Libraries in this collection — `libraries`

The libraries a collection draws from, the most notes first.

- **Reads:** `index` (*written*): the network's notes, counted by who published them.
- **Drawn as:** `rows`, `cards`. The first is the one a file gets when it names none (`variant:`).
- **A page of its own** (`page: true`): no.
- **In the starters:** `collection`.
- **Never shows:** Notes not marked for public use What any note says: counts only.

```yaml
boards:
  - kind: libraries
    source:
      index:
        limit: 6
```

### Put notes in this collection — `add`

How to put notes in this collection, step by step.

- **Reads:** `list`: steps written in the portal file.
- **Drawn as:** `cards`, `rows`. The first is the one a file gets when it names none (`variant:`).
- **A page of its own** (`page: true`): no.
- **In the starters:** `collection`.
- **Never shows:** Anything the file does not say.

```yaml
boards:
  - kind: add
    source:
      list:
        - title: Keep the note in your own library
          text: Reviewed, with its source.
        - title: Give it this collection's subject
          text: As the network's vocabulary spells it.
        - title: Publish it from your group's account
          text: The collection reads it from there.
```

## What it asks and gives

Needs, calls and ways in, named by their kind. No amounts.

### What it needs — `needs`

What the group asked for, each named by its kind of support.

- **Reads:** `account` (*written*): the open needs on the group's own account; `index` (*written*): a group's open needs as the network read them; `list`: needs written in the portal file.
- **Drawn as:** `rows`, `cards`. The first is the one a file gets when it names none (`variant:`).
- **A page of its own** (`page: true`): no.
- **In the starters:** `group`, `group-account`.
- **Never shows:** A need that is met or closed. An amount.

```yaml
boards:
  - kind: needs
    source:
      account:
        did: did:plc:riverbendgardens22222222
        reads: needs
        limit: 6
```

### Asked and offered — `asks`

What the groups of a network asked for and offer, beside the kinds of support.

- **Reads:** `index` (*written*): the network's open needs and offers; `list`: lines written in the portal file.
- **Drawn as:** `rows`, `cards`. The first is the one a file gets when it names none (`variant:`).
- **A page of its own** (`page: true`): no.
- **In the starters:** `network`.
- **Never shows:** A need or an offer that is closed. An amount.

```yaml
boards:
  - kind: asks
    source:
      index:
        limit: 8
```

### Calls and ways in — `calls` · thin

Open days and ways to take part.

> **Thin.** Drawn as rows, a line written in the portal file shows its text first and its title under it.

- **Reads:** `list`: ways in written in the portal file; `calendar` (*written*): a public calendar; `members`: the group's members' folder, only in a members' build: a public page shows its lock.
- **Drawn as:** `rows`, `cards`. The first is the one a file gets when it names none (`variant:`).
- **A page of its own** (`page: true`): no.
- **In the starters:** `group`.
- **Its pair:** `calendar` (Coming up): the same board under another heading, for now.
- **Never shows:** Anything that needs an account to see.

```yaml
boards:
  - kind: calls
    heading: Come by
    source:
      list:
        - title: Saturday digging
          text: Every Saturday morning, all welcome.
        - title: Seed swap
          text: Bring seed, take seed.
```

### Coming up — `calendar` · thin

What is coming up, soonest first.

> **Thin.** Shows at most ten events whatever the file says, and counts from the day the page is built.

- **Reads:** `calendar` (*written*): a public calendar's address (.ics): each event's title, day and link; `list`: events written in the portal file; `members`: the group's members' folder, only in a members' build: a public page shows its lock.
- **Drawn as:** `rows`, `cards`. The first is the one a file gets when it names none (`variant:`).
- **A page of its own** (`page: true`): no.
- **In the starters:** none.
- **Its pair:** `calls` (Calls and ways in): the same board under another heading, for now.
- **Never shows:** An event that has passed. Anything of a calendar that needs signing in.

```yaml
boards:
  - kind: calendar
    source:
      calendar: https://calendar.riverbend.example/open-days.ics
```

### Joining — `joining`

Who can join and how, in a few steps.

- **Reads:** `list`: steps written in the portal file.
- **Drawn as:** `cards`, `rows`; in the six looks: `cards`. The first is the one a file gets when it names none (`variant:`).
- **A page of its own** (`page: true`): no.
- **In the starters:** `network`.
- **Never shows:** Anything the file does not say.

```yaml
boards:
  - kind: joining
    source:
      list:
        - title: Who can join
          text: A group, not a person.
        - title: How
          text: Publish a link to the network from your group's
            account.
```

### If you build — `build`

Where the code is, its licence and its latest release.

- **Reads:** `repository` (*written*): a public repository: its address, licence and latest release; `list`: lines written in the portal file.
- **Drawn as:** `rows`, `cards`. The first is the one a file gets when it names none (`variant:`).
- **A page of its own** (`page: true`): no.
- **In the starters:** `project`.
- **Never shows:** A private repository: the build stops rather than show one.

```yaml
boards:
  - kind: build
    source:
      repository: owner/tidepool
```

### If you fund — `fund`

What the project needs, each named by its kind of support.

- **Reads:** `list`: lines written in the portal file; `funding` (*written*): funders, pools and calls as read from their own pages.
- **Drawn as:** `cards`, `rows`. The first is the one a file gets when it names none (`variant:`).
- **A page of its own** (`page: true`): no.
- **In the starters:** `project`.
- **Its pair:** `pools` (Funders and pools): the same board under another heading, for now.
- **Never shows:** An amount. A payout route, a reviewer or a person.

```yaml
boards:
  - kind: fund
    heading: If you fund
    source:
      list:
        - title: Tools and equipment
          text: Seed trays and a cold frame.
        - title: Skills and know-how
          text: A day of grafting each winter.
```

### Funders and pools — `pools` · stub

Funders, pools and open calls a group could apply to, as read from their own pages.

> **Stub.** Drawn here through the engine, but the portals command cannot build it yet: it has no way to be handed co-fund's records.

- **Reads:** `funding` (*written*): co-fund's dataset: each entry as read, with where and when.
- **Drawn as:** `rows`, `cards`. The first is the one a file gets when it names none (`variant:`).
- **A page of its own** (`page: true`): no.
- **In the starters:** none.
- **Its pair:** `fund` (If you fund): the same board under another heading, for now.
- **Never shows:** An amount. A payout route, a reviewer or a person. An entry withdrawn or not yet reviewed.

```yaml
boards:
  - kind: pools
    source:
      funding:
        show: pools
        limit: 6
```

## Who it is with

The networks and places around a group, and whether each names it back.

### Networks — `networks`

The networks a group names, and what it says it is to each.

- **Reads:** `index` (*written*): the group's links to networks, as the network read them; `list`: networks written in the portal file.
- **Drawn as:** `rows`, `cards`. The first is the one a file gets when it names none (`variant:`).
- **A page of its own** (`page: true`): no.
- **In the starters:** `group`.
- **Never shows:** Groups that asked to be left off

```yaml
boards:
  - kind: networks
    source:
      index:
        member: did:plc:riverbendgardens22222222
        limit: 6
```

### Members — `members`

The groups in a network, each in its own words.

- **Reads:** `index` (*written*): the network's members and each one's profile.
- **Drawn as:** `cards`, `rows`. The first is the one a file gets when it names none (`variant:`).
- **A page of its own** (`page: true`): no.
- **In the starters:** none.
- **Never shows:** Groups that asked to be left off A person: members are groups.

```yaml
boards:
  - kind: members
    source:
      index:
        limit: 20
```

### What they know — `knows`

What the groups of a network know, by subject, with who keeps notes on each.

- **Reads:** `index` (*written*): the network's notes, counted by subject.
- **Drawn as:** `cards`, `rows`. The first is the one a file gets when it names none (`variant:`).
- **A page of its own** (`page: true`): no.
- **In the starters:** `network`.
- **Never shows:** Notes not marked for public use What any note says: counts only.

```yaml
boards:
  - kind: knows
    source:
      index:
        limit: 8
```

### Map — `map`

Which groups name each other, and whether both do.

- **Reads:** `index` (*written*): the links groups published to each other.
- **Drawn as:** `map`, `rows`. The first is the one a file gets when it names none (`variant:`).
- **A page of its own** (`page: true`): no.
- **In the starters:** `network`.
- **Never shows:** Groups that asked to be left off A group no tie touches, in the six looks.

```yaml
boards:
  - kind: map
    source:
      index:
        limit: 50
```

### Where they are — `globe`

Where the groups are, as they publish it.

- **Reads:** `certified` (*written*): the groups' Certified profiles: name, country, kind and a point.
- **Drawn as:** `globe`, `flat`, `cards`, `rows`. The first is the one a file gets when it names none (`variant:`).
- **A page of its own** (`page: true`): no.
- **In the starters:** `network`.
- **Never shows:** Where a group is, closer than about 10 km Groups that asked to be left off Accounts Certified marks as tests

```yaml
boards:
  - kind: globe
    source:
      certified:
        show: groups
        limit: 50
```

## What it runs on

The tools under the page.

### What it runs on — `runs`

The tools the page and the group run on, and others that work with the same accounts.

- **Reads:** `list`: tools written in the portal file.
- **Drawn as:** `cards`, `rows`; in the six looks: `cards`. The first is the one a file gets when it names none (`variant:`).
- **A page of its own** (`page: true`): no.
- **In the starters:** `library`, `network`, `project`.
- **Never shows:** Anything the page does not read: the second row only names apps.

```yaml
boards:
  - kind: runs
    source:
      list:
        - title: Tidepool
          text: Keeps the garden's records as files.
          href: https://tidepool.example
        - title: A shared calendar
          text: Open days, published as a public calendar.
    alongside:
      - title: A reading-list app
        text: Works with the same account.
```

## The starters

Which boards each starter writes, in its order. `portals new <name> --starter <starter>` writes one.

- **A group** (`group`, in linen): `collections`, `needs`, `networks`, `calls`, `list`.
- **A group, from its account** (`group-account`, in linen): `collections`, `notes`, `links`, `cards`, `needs`.
- **A project** (`project`, in linen): `offer`, `standing`, `collections`, `build`, `fund`, `runs`.
- **A library** (`library`, in meadow): `collections`, `cards`, `links`, `runs`, `list`.
- **A collection** (`collection`, in meadow): `libraries`, `notes`, `cites`, `collections`, `add`.
- **A network** (`network`, in atlas): `record`, `knows`, `asks`, `globe`, `map`, `runs`, `joining`.
