#!/usr/bin/env bash
# Moves `live` up to main and waits until the site answers with that commit.
# Run by .github/workflows/release.yml from a full checkout; see CLAUDE.md, "Shipping".
#
# The site's /version page is the only proof used that Vercel built a release:
# Vercel does not always leave a GitHub deployment record.
set -euo pipefail

SITE="${SITE:-https://www.kanyeranker.com}"
POLL_SECONDS="${POLL_SECONDS:-15}"
# Vercel holds a build until main's CI passes, which can take most of half an hour after a merge
RELEASE_WAIT="${RELEASE_WAIT:-2400}"
# An older commit may only mean that a release is still building, so wait before pushing `live` again
STALE_WAIT="${STALE_WAIT:-900}"
SUMMARY="${GITHUB_STEP_SUMMARY:-/dev/null}"

say() { echo "$1" | tee -a "$SUMMARY"; }

# The commit the site answers with, or nothing if the page is missing, empty or not a commit
site_commit() {
  local body
  body=$(curl -fsS --max-time 20 "$SITE/version" 2>/dev/null | tr -d '[:space:]') || return 0
  if [[ "$body" =~ ^[0-9a-f]{40}$ ]]; then echo "$body"; fi
}

# True when the site has $1, or a later commit from a release made in the meantime
site_has() {
  local commit
  commit=$(site_commit)
  [ -n "$commit" ] || return 1
  [ "$commit" != "$1" ] || return 0
  git fetch --quiet origin live 2>/dev/null || true
  git merge-base --is-ancestor "$1" "$commit" 2>/dev/null
}

# wait_for_site <commit> <seconds>
wait_for_site() {
  local deadline=$((SECONDS + $2))
  until site_has "$1"; do
    [ "$SECONDS" -lt "$deadline" ] || return 1
    sleep "$POLL_SECONDS"
  done
}

push_live() {
  local attempt
  for attempt in 1 2 3; do
    if git push origin "$main_sha:refs/heads/live"; then return 0; fi
    sleep "$POLL_SECONDS"
  done
  echo "::error::Could not push live. If the branch is missing, the next run creates it again."
  return 1
}

git fetch --quiet origin main
main_sha=$(git rev-parse FETCH_HEAD)
live_sha=$(git ls-remote origin refs/heads/live | cut -f1)
site_sha=$(site_commit)

if [ "$live_sha" = "$main_sha" ]; then
  if [ -z "$site_sha" ]; then
    echo "::warning::$SITE/version gives no commit, so there is no telling whether the last release was built. Nothing was changed."
    exit 0
  fi
  if site_has "$main_sha"; then
    say "Nothing new on main since the last release, and the site has it. No deployment made."
    exit 0
  fi
  if ! git merge-base --is-ancestor "$site_sha" "$main_sha" 2>/dev/null; then
    echo "::warning::The site answers with $site_sha, which is not an older commit of main. Nothing was changed."
    exit 0
  fi
  echo "live is at $main_sha but the site still answers with $site_sha. Waiting in case it is still building."
  if wait_for_site "$main_sha" "$STALE_WAIT"; then
    say "The last release finished building. No deployment made."
    exit 0
  fi
  # Pushing an unmoved branch does nothing, so Vercel only gets a new event if the branch goes away first
  say "The site never got the last release, so live is being deleted and pushed again at the same commit."
  git push origin --delete live
  push_live
  previous=$site_sha
else
  if [ -n "$live_sha" ]; then
    git fetch --quiet origin live
    if ! git merge-base --is-ancestor "$live_sha" "$main_sha"; then
      echo "::error::live has commits that main does not. Merge them into main first; a release never rewrites live."
      exit 1
    fi
  fi
  push_live
  previous=${live_sha:-$site_sha}
fi

echo "live is at $main_sha. Waiting for the site to answer with it."
if ! wait_for_site "$main_sha" "$RELEASE_WAIT"; then
  echo "::error::live is at $main_sha but $SITE/version never answered with it (last answer: $(site_commit)). Check the build on Vercel, and main's CI, which holds a build until it passes. The next run pushes live again."
  exit 1
fi

say "## Released to the live site"
say ""
if [ -n "$previous" ]; then
  say "$(git log --format='- %s' "$previous..$main_sha")"
else
  say "- $(git log -1 --format=%s "$main_sha")"
fi

# A push made with the workflow token starts no other workflow, so ask for the Bing ping directly
if [ -n "${GH_TOKEN:-}" ] && [ -n "$previous" ] && ! git diff --quiet "$previous" "$main_sha" -- index.html albums/index.html; then
  gh workflow run indexnow.yml --repo "$GITHUB_REPOSITORY" --ref live
fi
