# Better Diff

A [Paseo](https://paseo.sh) plugin: a Sublime Merge-style diff and staging view for a workspace's worktree, made for reviewing what agents change.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/side-by-side-dark.png">
  <img alt="Better Diff in Paseo, in a tab beside an agent's: the worktree's modified, untracked and staged files on the left, under the sidebar's Files tab, and on the right a hunk of a TypeScript file's diff side by side, syntax highlighted, each removed line level with the line that replaced it and the words changed within them highlighted, with Discard Hunk and Stage Hunk in its bar, and along the bottom the keys that work on the hunk" src="docs/screenshots/side-by-side-light.png">
</picture>

> [!WARNING]
> This project is completely vibe coded. It's checked by property tests against real git, mutation testing in which a test has to catch every mutant, end-to-end tests in Paseo's UI, and strict type checking and linting.

## Features

### Read every change

Diffs are syntax highlighted, with the words that changed within a line highlighted, as delta does. They're side by side where the panel has room for your line length, and inline where it hasn't, or always one or the other, as you set it. The panel refreshes as agents change the worktree, without moving the view.

### Stage exactly what you mean to

Stage, unstage and discard whole files, hunks or selected lines. Select lines with the pointer or the keyboard, and their actions show in a bar right over them.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/lines-dark.png">
  <img alt="The added lines of a new method selected in an inline diff, with a bar over them of Discard, Stage, Comment and Copy, and Stage Lines named above it with its key, Return, and along the bottom the keys that work on the selected lines" src="docs/screenshots/lines-light.png">
</picture>

### Review what agents change

Comment on a line, or on several, as you read, in what an agent left uncommitted or in what its branch has committed. Comments stay pending, as in a GitHub review, following their lines as you stage or discard, or an agent edits or commits the file, until you look them over and send them, with a message of your own, to an agent in the workspace, which gets them once its turn ends if it's at work, or to a new one. A pending review is kept on the workspace, so it outlives its tab and shows on your other devices, and the workspace's row in Paseo's sidebar says how many comments are waiting.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/review-dark.png">
  <img alt="A review of three pending comments on lines a branch committed, in three files, each with the line it's on, a message for the agent above them, and Send feedback, and behind it, one of the comments under its line in the diff, marked Pending, and how many comments are on each file by its path in the sidebar" src="docs/screenshots/review-light.png">
</picture>

### See what a branch did

The sidebar has two tabs, as Sublime Merge's has: Commits, which lists the branch's commits since it left its base, under a row of the uncommitted changes, and Files. What's selected in Commits is what Files lists: the uncommitted changes, or the files the branch's commits change, as a pull request does. Select a commit to read it on its own, or see what's landed on the base meanwhile.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/branches-dark.png">
  <img alt="A branch five commits ahead of origin/main, named in the bar under the sidebar's Commits tab, its commits listed under a row of the uncommitted changes, each one's subject over its author and when it was written, with how many files it changes where that's more than one, and under them the two commits new on origin/main. One commit is selected: above its files' diffs, its message in a monospace font with its subject in bold and its trailers dimmed, and under it, one to a row, its author, when it was written and when a rebase committed it, how many files and lines it changes, and its hash" src="docs/screenshots/branches-light.png">
</picture>

A bar at the top of Commits names what's compared, and picks any two: another base, another branch or a commit as the head, or the two swapped. Its pickers list the branches most recently committed to first, each with how far it is from the other of the two, its last commit, and the worktree that has it checked out. It only reads commits and branches, and changes none.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/pickers-dark.png">
  <img alt="The base's picker open under the bar in Commits, listing first the default base, origin/main, checked, and then the repository's branches, other agents' among them, each with how many commits it has that the branch hasn't and the branch has that it hasn't, its last commit's subject and how long ago that was, and for the branches checked out in other worktrees, the worktree's name" src="docs/screenshots/pickers-light.png">
</picture>

### Find in the diff

⌘F, or Ctrl+F off a Mac, finds in the open file's diff, or in all of a group's, lines the view hasn't rendered yet included. Smart case, as in ripgrep.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/find-dark.png">
  <img alt="The find bar under the diffs of all the files a branch's commits change, under a bar saying they're expire-cached-forecasts since origin/main, 5 commits, finding clock, with the first of its 28 matches current and those in sight highlighted, Clock among them, and along the bottom the find bar's keys" src="docs/screenshots/find-light.png">
</picture>

### Keyboard first

The arrows move between files, hunks and lines, Enter stages, Backspace discards, and Shift widens either to the whole file. A strip along the bottom shows the keys for where you are.

### Even more

- Hide whitespace changes, and show unchanged lines around a hunk or the entire file.
- Handles renames, mode changes, binary files and symlinks. Generated files and large diffs are collapsed.
- Ignores untracked files in a `.gitignore`, `.git/info/exclude` or your global excludes file.

The full behaviour is in [SPEC.md](SPEC.md).

Syntax highlighting comes from Paseo's highlighter, [`@getpaseo/highlight`](https://github.com/getpaseo/paseo/tree/main/packages/highlight), and file icons from the set [Paseo's Changes tab](https://github.com/getpaseo/paseo/blob/main/packages/app/src/components/material-file-icons.ts) has. For a missing language or icon, open an issue with [Paseo](https://github.com/getpaseo/paseo/issues), not here.

Needs Paseo 0.18.2 or later.

```sh
paseo plugin add npm:@jozuas/better-diff
```

## What it reads and changes

Better Diff runs git in the workspace's worktree, on the host Paseo's daemon runs on. It reads the repository's commits and branches, and the base Paseo keeps for a worktree it made, and changes none of them. Staging and unstaging change the index, and discarding changes the worktree's files, which git can't bring back. Its only other writes are the ignore rules you add, to the file you pick, and a copy of the index it makes in the system's temporary directory and deletes again. Copy file contents reads a file from the worktree to the clipboard.

Pending review comments and the review's message are kept on the workspace by Paseo's daemon. A review goes only to the agent you pick when you send it, as a message with each comment and the lines around it, and so to that agent's provider, as any message to it does. A new agent started for it takes the provider, model and mode of the agent last active.

Better Diff makes no network requests of its own.

## Limitations

- Paseo's mobile app isn't supported.
- No git operations beyond staging: fetch, pull and push, commit, amend, checkout, merge, rebase, cherry-pick, revert, stash, and making, renaming or deleting a branch or setting its upstream are planned for v3. Until then, commit from Paseo itself, and a remote branch is as it was last fetched.
- No GitHub pull request reviews: planned for v4.
- No commit graph, tags in the pickers, or history of one file.
- Review comments have no keys yet: they take the pointer.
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
