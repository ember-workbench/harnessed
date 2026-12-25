---
'@harnessed-ts/storybook': patch
---

A step label hides a secret argument in more cases: next to a parameter with a default value or a
destructured parameter, in a rest parameter, and in an arrow function without parentheses. An
argument that JSON cannot hold, such as a bigint or a circular object, does not fail the step.
