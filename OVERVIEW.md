Better Diff is a diff and staging view for a workspace's git worktree, made for reviewing what agents change and sending them feedback. It opens in a tab beside your agents and refreshes as they work, without moving the view.

Diffs are syntax highlighted, and the words that changed within a line stand out. They're side by side where the panel is wide enough and inline where it isn't, unless you choose one.

Stage, unstage or discard a whole file, a hunk, or only the lines you select, with the pointer or the keyboard. The arrows move between files, hunks and lines, Enter stages and Backspace discards, and a strip along the bottom shows the keys that work where you are.

Comment on lines as you read, in uncommitted changes or in a branch's commits. Comments stay pending, kept with the workspace, and follow their lines as the files change. When you're ready, send them with a message of your own to an agent in the workspace, or to a new one. Or send any one by itself. Mark each file as reviewed as you read it, and it folds away until it changes.

Where the branch has a pull request on GitHub, what it's for and who's reviewed it show over its diffs, and its review threads show under their lines. Reply to them, resolve them, or send them to an agent to address, and post your own comments as one review that comments, approves or requests changes.

The Commits tab lists a branch's commits since it left its base, and the commits that have landed on the base since. Read everything the branch changed in one view, a single commit, or several together, or compare any two branches or commits. Once you've sent a review, it has the changes since too, committed or not, without what you'd read already.

Needs Paseo 0.18.2 or later, and git on the host Paseo's daemon runs on. Pull request reviews need GitHub's CLI, `gh`, there too, signed in.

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
