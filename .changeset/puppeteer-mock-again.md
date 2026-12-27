---
'@harnessed-ts/puppeteer': patch
---

After `resetMocks()`, a page can load again: each request had no answer and waited. A second mock
of a page can mock sockets. `HarRecording.stop()` waits up to one second for a response that is still
being read. A chord that Puppeteer cannot press holds no modifier after it fails.
