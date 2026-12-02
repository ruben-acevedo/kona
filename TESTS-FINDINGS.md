# Unit test findings

Scenarios identified during source review. The passing unit test count excludes these findings.

| Location | Scenario and observed code behavior |
|---|---|
| `main/data/passwords.js:32`, `main/data/passwords.js:264` | A vault containing valid JSON with `{"entries":null}` overwrites the default array. Listing passwords then calls `.map()` on null and throws. |
| `main/data/autofill.js:30`, `main/data/autofill.js:257` | An autofill store containing `{"cards":null}` parses successfully, but listing saved data throws when mapping the cards. |
| `main/data/autofill.js:70`, `main/data/autofill.js:73` | An Elo card matching the module's 4011 prefix is labeled Visa because the broader Visa prefix matches first. |
| `main/data/autofill.js:198` | Saving a card with separate numeric expiry fields accepts month 13. The combined expiry parser checks the range, but the separate-field branch stores the supplied month. |
| `renderer/omnibox-smart.js:71` | For the expression `10^300`, the finite result passes validation but multiplying by the rounding scale overflows. The answer returned to the address bar is Infinity. |
| `main/security/safe-browsing.js:135` | When a list fetch rejects, its one-minute abort timer remains scheduled. When the server responds with headers but stalls during the body, the timer has already been cleared and the update can remain pending. |
| `main/security/safe-browsing.js:202` | The Google verdict cache uses the second lookup expression. For two different paths without query strings on the same host this can be the same host root, so a verdict for one page can be reused for another. |
| `main/data/autofill.js:198` | Saving a card with separate month and year fields stores a two-digit year such as `27` unchanged. The combined-expiry parser normalizes it to 2027, but the separate-field branch skips that conversion. |
