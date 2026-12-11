# Git cheat sheet

Everyday commands, kept **short**.

| Command | What it does |
|---|---|
| `git status` | show changed files |
| `git add -p` | stage hunks interactively |
| `git commit --amend` | rewrite the last commit |

```bash
# undo the last commit but keep the changes
git reset --soft HEAD~1   # **not** a hard reset
```

More at <https://git-scm.com/docs>.
