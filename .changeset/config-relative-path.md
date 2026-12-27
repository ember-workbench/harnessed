---
'@harnessed-ts/config': patch
---

`loadConfig` and `loadConfigFor` accept a relative path. A relative path gave an error when the
folder had a `harnessed.config.ts`, and `loadConfigFor` did not look above the working directory.
