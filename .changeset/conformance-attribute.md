---
'@harnessed-ts/conformance': patch
---

The spec "attribute() returns null for an attribute that is not set" now reads an attribute that is
not set. Before, a driver that gave an empty string passed it. The catalog's own `deepEqual` tells an
array with holes from an empty one.
