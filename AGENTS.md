<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Quy ước dự án

- Mỗi việc một nhánh, tách từ `main`: `feat/…`, `fix/…`, `chore/…`, `docs/…`. Gộp vào `main` qua pull request.
- Commit theo [Conventional Commits](https://www.conventionalcommits.org/). Tác giả và người commit chỉ là `NexoZegknost`: không thêm dòng `Co-Authored-By` hay `Claude-Session`.
- Phiên bản `vX.Y.Z` theo [SemVer](https://semver.org/): gắn tag trên `main`, `version` trong `package.json` khớp với tag.
- Trước khi mở pull request, chạy `npm run lint`, `npm run typecheck`, `npm test` và `npm run build`.
- Dùng skill `ponytail` khi viết code và `ponytail-review` khi rà soát.
