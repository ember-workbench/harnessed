---
'@harnessed-ts/mock': patch
---

`.once()` and `.times(n)` answer the right number of requests when requests run at the same time.
A pattern with the g flag matches each request. A predicate, a validator or a reply schema that
throws is reported by `verify()`, and the request is answered: it could wait without end. A request
with a `variables` parameter that is not JSON, or a path escape that is not valid, is answered too.
`fromHar` replays each cookie of a response, and a request that failed. A mocked WebSocket sends
its close event after `close()`, not inside it.
