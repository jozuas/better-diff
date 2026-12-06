Better Diff is a diff and staging view for a workspace's git worktree, made for reviewing what agents change. It opens in a tab beside your agents and refreshes as they change the worktree, without moving the view.

Read changes side by side or inline, syntax highlighted, with the words that changed within a line highlighted. Stage, unstage or discard whole files, hunks or selected lines, with the pointer or the keyboard. Find in a file's diff, or in all of a group's.

See what a branch did. The sidebar's Commits tab lists the branch's commits since it left its base, and the commits that have landed on the base meanwhile. Read the branch's changes together, as a pull request shows them, or one commit at a time, or pick any two branches or commits to compare.

Comment on lines as you read, in uncommitted changes or in what a branch has committed. Comments stay pending, following their lines as the files change, until you send them, with a message of your own, to an agent in the workspace, or to a new one.

Needs Paseo 0.18.2 or later, and git on the host Paseo's daemon runs on. Paseo's mobile app isn't supported. Better Diff's settings choose side-by-side or inline diffs, or Auto, which picks by the panel's width and the line length you set, and whether to hide changes only to whitespace.

## What it reads and changes

Better Diff runs git in the workspace's worktree, on the host Paseo's daemon runs on. It reads the repository's commits and branches, and the base Paseo keeps for a worktree it made, and changes none of them. Staging and unstaging change the index, and discarding changes the worktree's files, which git can't bring back. Its only other writes are the ignore rules you add, to the file you pick, and a copy of the index it makes in the system's temporary directory and deletes again.

Pending comments and the review's message are kept on the workspace by Paseo's daemon, so they show on your other devices. A review goes only to the agent you pick when you send it, as a message with each comment and the lines around it, and so to that agent's provider, as any message to it does.

Better Diff makes no network requests of its own, so a remote branch is as it was last fetched.

## Limitations

Better Diff stages, unstages and discards, and makes no other changes to the repository: commit, fetch, push, check out, merge or rebase from Paseo itself or a terminal. A file with merge conflicts shows "Merge conflicts" instead of its diff, and a submodule is only staged and unstaged whole.
