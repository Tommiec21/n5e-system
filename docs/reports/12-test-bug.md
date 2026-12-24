---
number: 12
title: "Test Bug"
type: bug
severity: annoying
status: open
created: 2026-12-24
closed: 
url: https://github.com/Tommiec21/n5e-system/issues/12
---

# #12 Test Bug

**Type:** Bug · **Severity:** Annoying

### What happened

Test. Lots of stuff. Things.

### What I expected

Test

### Steps to reproduce

Test

### Details

| | |
|---|---|
| N5e | 0.117.0-alpha.1 |
| Foundry | 13.351 |
| Browser | Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 Edg/159.0.0.0 |
| HUD layout | fan |
| Opened from | Game Settings |
| User role | GM |

<details><summary>Recent console errors (1)</summary>

```
[22:23:14] Failed data preparation for Scene.W6WEfQ5BTzioS4fR.Token.mCemdsbWAoMYMIo8.Actor.JuFYKJb60g8iKoa2. Maximum call stack size exceeded
    at Hooks.onError (http://localhost:30000/scripts/foundry.mjs:23854:24)
    at N5eActor._safePrepareData (http://localhost:30000/scripts/foundry.mjs:32568:17)
    at N5eActor._initialize (http://localhost:30000/scripts/foundry.mjs:32398:12)
    at new DataModel (http://localhost:30000/scripts/foundry.mjs:11420:10)
    at new ClientDocumentMixin (http://localhost:30000/scripts/foundry.mjs:32362:7)
```

</details>

---
_Sent from the N5e in-game reporter (N5e 0.117.0-alpha.1)._
