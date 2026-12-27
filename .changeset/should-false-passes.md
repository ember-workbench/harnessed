---
'@harnessed-ts/should': patch
---

`eql` and `deep.equal` no longer pass for two errors, URLs or `URLSearchParams` with different text,
or for two sets with a different number of equal members. `include` no longer passes for a property
that the object does not have. A failure message can print a date that is not valid.
