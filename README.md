# Better Diff

A [Paseo](https://paseo.sh) plugin: a Sublime Merge-style diff and staging view for a workspace's worktree, made for reviewing what agents change and sending them feedback.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/staging-dark.png">
  <img alt="Better Diff in Paseo, in a tab beside an agent's: the worktree's modified, untracked and staged files on the left, under the sidebar's Files tab, and on the right a hunk of a TypeScript file's diff, inline and syntax highlighted, with the words changed within its lines highlighted and Discard Hunk and Stage Hunk in its bar. One added line is selected, with a bar over it of Discard, Stage, Comment and Copy, and Stage Lines named above it with its key, Return, and along the bottom are the keys that work on the selected line" src="docs/screenshots/staging-light.png">
</picture>

> [!WARNING]
> This project is completely vibe coded. It's checked by property tests against real git, mutation testing in which a test has to catch every mutant, end-to-end tests in Paseo's UI, and strict type checking and linting.

## Features

### Read every change

Diffs are syntax highlighted, and the words that changed within a line stand out. They're side by side where the panel is wide enough and inline where it isn't, unless you choose one. The panel refreshes as agents work, without moving the view.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/side-by-side-dark.png">
  <img alt="A hunk of a TypeScript file's diff side by side, syntax highlighted, each removed line level with the line that replaced it and the words changed within them highlighted, with Discard Hunk and Stage Hunk in its bar, and along the bottom the keys that work on the hunk" src="docs/screenshots/side-by-side-light.png">
</picture>

### Stage exactly what you mean to

Stage, unstage or discard a whole file, a hunk, or only the lines you select, with the pointer or the keyboard.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/unstaging-dark.png">
  <img alt="A file with one hunk staged and the rest not, listed under both Modified files and Staged files in the sidebar. Its staged hunk's diff is side by side, with Unstage Hunk in the hunk's bar, and one staged line is selected, with a bar over it of Unstage, Comment and Copy, and Unstage Lines named above it with its key, Return" src="docs/screenshots/unstaging-light.png">
</picture>

### Send agents your review

Comment on lines as you read, in uncommitted changes or in a branch's commits. Comments stay pending, kept with the workspace, and follow their lines as the files change. When you're ready, send them with a message of your own to an agent in the workspace, or to a new one. Or send any one by itself.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/review-dark.png">
  <img alt="A review of three pending comments on lines a branch committed, in three files, each with the line it's on, a message for the agent above them, and Send feedback, and behind it, one of the comments under its line in the diff, marked Pending, and how many comments are on each file by its path in the sidebar" src="docs/screenshots/review-light.png">
</picture>

### Review pull requests

Where the branch has a pull request on GitHub, what it's for and who's reviewed it show over its diffs, and its review threads show under their lines, follow them as you and your agents change the files, and stay beside what changes the lines themselves. Reply to them, resolve them, or send them to an agent to address, with a note of your own, and see which agent has each. Post your own comments as one review that comments, approves or requests changes. That takes [GitHub's CLI](https://cli.github.com), `gh`, installed on the host and signed in.

### See what a branch did

The Commits tab lists a branch's commits since it left its base, and the commits that have landed on the base since. Read everything the branch changed in one view, a single commit, or several together, or compare any two branches or commits.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/branches-dark.png">
  <img alt="A branch five commits ahead of origin/main, named in the bar under the sidebar's Commits tab, its commits listed under a row of the uncommitted changes, each one's subject over its author and when it was written, with how many files it changes where that's more than one, and under them the two commits new on origin/main. One commit is selected: above its files' diffs, its message in a monospace font with its subject in bold and its trailers dimmed, and under it, one to a row, its author, when it was written and when a rebase committed it, how many files and lines it changes, and its hash" src="docs/screenshots/branches-light.png">
</picture>

### Read what changed since your review

Mark each file as reviewed as you read it, and it folds away until it changes, whether it's then staged, committed or rebased. Once you've sent a review, to an agent or to GitHub, or a pull request's threads to an agent, the Commits tab has a row of the changes since: what's been done with it, committed or not, without what you'd read already, and the pull request you reviewed says how many files they change. On someone else's, they go from your review on GitHub, whatever you've asked an agent since.

### Keyboard first

The arrows move between files, hunks and lines. Enter stages and Backspace discards, with Shift for the whole file. A strip along the bottom shows the keys that work where you are.

### Even more

- Hide changes to whitespace, and show the unchanged lines around a hunk, or the whole file.
- Renames, mode changes, binary files and symlinks show as such, and generated files and large diffs start collapsed.

The full behaviour is in [SPEC.md](SPEC.md).

Syntax highlighting comes from Paseo's highlighter, [`@getpaseo/highlight`](https://github.com/getpaseo/paseo/tree/main/packages/highlight), and file icons from the set [Paseo's Changes tab](https://github.com/getpaseo/paseo/blob/main/packages/app/src/components/material-file-icons.ts) has. For a missing language or icon, open an issue with [Paseo](https://github.com/getpaseo/paseo/issues), not here.

Needs Paseo 0.18.2 or later.

```sh
paseo plugin add npm:@jozuas/better-diff
```

## What it reads and changes

Better Diff runs git in the workspace's worktree, on the host Paseo's daemon runs on. It reads the repository's commits and branches, the base Paseo keeps for a worktree it made, and from Paseo, which asks GitHub for it, the branch's pull request, and changes none of them. Staging and unstaging change the index, and discarding changes the worktree's files, which git can't bring back. Its only other writes are the ignore rules you add, to the file you pick, a copy of the index it makes in the system's temporary directory and deletes again, and as you send a review or mark a file as reviewed, a copy of the worktree's files, but for those git ignores, for telling what changes since, and from then on another each time they change while Better Diff is open, and as you post a review, which commit you read it at. They're kept in `better-diff/` in the worktree's git directory, apart from the repository's own objects, and never leave the host: the last 16 reviews' are kept, and the older ones deleted, and those made since are deleted as newer ones take their place. Copy file contents reads a file from the worktree to the clipboard.

Pending review comments and replies, which pull request each is for, the review's message, which files you've marked as reviewed, which agents you've sent threads to, the base you keep for a branch and which pull requests its branches have had are kept on the workspace by Paseo's daemon. So is which of them you've posted, as hashes, and how many, and why the last weren't, so that nothing's posted twice, and you're told what came of each. What hadn't reached it as Paseo reloaded, closed or was hidden behind another app waits in Paseo's own storage on your device until Better Diff next opens there, and so does a comment or a reply you were still writing as it closed. A review goes only to the agent or the pull request you pick when you send it. An agent gets it as a message with each comment and the lines around it, and so does that agent's provider, as with any message to it, and the same goes for the threads of a pull request that you send to one. A new agent started for it takes the provider, model and mode of the agent last active.

## What it asks GitHub

Better Diff makes network requests only where the branch checked out has a pull request on GitHub, and only to the host that's on. It makes them through GitHub's CLI, `gh`, on the host Paseo's daemon runs on, as whoever is signed in to it there, and never has the token itself:

- It reads the pull request, its reviews and their threads as its panel opens, each minute while it shows, as you open its tab or the review, as you or an agent commits or pushes, and before and after you post something.
- It fetches the pull request's commits that the repository hasn't, to find the lines the threads are on, and what's changed since your last review. No branch, tag or other ref changes.
- It posts a review with your comments, replies and message once you press what posts it and confirm, and resolves or unresolves a thread as you press that. Nothing else is written there.

An image in a comment shows as a link, as loading it would tell whoever wrote the comment that you read it. Without `gh`, or signed out of it, everything else works as before.

## Limitations

- Paseo's mobile app isn't supported.
- No git operations beyond staging: fetch, pull and push, commit, amend, checkout, merge, rebase, cherry-pick, revert, stash, and making, renaming or deleting a branch or setting its upstream are planned for v4. Until then, commit from Paseo itself, and a remote branch is as it was last fetched.
- Only the pull request of the branch checked out can be reviewed, and only one on GitHub. One just opened can take two minutes to show, as Paseo looks for a new one that often. GitHub takes no comment on a line more than three lines from any change of the pull request's, so one stays pending, and can still go to an agent.
- No commit graph, tags in the pickers, or history of one file.
- Merge conflicts aren't handled: a conflicted file shows "Merge conflicts" instead of its diff.
- Submodules are only staged and unstaged whole, to the commit they're at: one shows "Submodule" instead of its diff, and can't be discarded.

## Inspiration / credits

Better Diff borrows heavily from these, and ports some of their code outright:

- [Sublime Merge](https://www.sublimemerge.com/)
- [Linear reviews](https://linear.app/docs/diffs)
- [Magit](https://magit.vc/)
- [lazygit](https://github.com/jesseduffield/lazygit)
- [delta](https://dandavison.github.io/delta/)
- [GitHub](https://github.com/)
- [VS Code](https://code.visualstudio.com/)

## Contributing

Pull requests aren't accepted. Please open an issue instead, well written and reproducible: the steps that cause the problem, what you expected, what happened, and your Paseo version.

## License

[MIT](LICENSE).
