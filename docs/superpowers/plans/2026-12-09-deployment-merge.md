# Deployment merge Implementation Plan
Goal: v019 gameplay + supplied deployment/configuration, saved asv0.1.10.
- [x] Copy PM2, workflow, backend configuration and Vite env proxy only; preserve gameplay hashes.
- [x] Add deployment settings/path validation before any SSH/rsync; run tests/typecheck before build.
- [x] Verify config defaults/invalid values, PM2 single process, full regression/build/local HTTP.
- [x] Save Desktop version plus small source ZIP; do not deploy or push.

Validation: 50tests pass, typecheck0errors0warnings, build/staticroutes, PM2singlefork, YAML+Bashsyntax andtargetvalidation allpass. Gameplayhash comparison passes. Localsocket52s0crash. Independentreview noimportantfindings. No remote deployment or push.
