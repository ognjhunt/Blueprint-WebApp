# Not covered (2026-12-04)

What this stress test did not exercise, and why. Each line is "not tested": nothing here is known to work or to fail.

| Path | Why not | What would cover it |
| --- | --- | --- |
| Safari on a real iPhone | No computer of the owner's was attached (`list_computer_folders` listed none), so the iOS Simulator could not run. WebKit as an iPhone 13 ran in Playwright (`browsers.md`). Not tested: the iPhone keyboard over the form, autocorrect, the camera and camera roll, a locked phone mid-upload, Larger Text, VoiceOver. | The ten-minute checklist in `browsers.md` on a real phone, or the iOS Simulator from an attached Mac. |
| The public start form in production | The brief allows up to 2 posts with Blueprint's internal test inbox and the owner's yes in this conversation; neither the yes nor the address was given. | The owner's yes and the inbox's address in a session; then one post, read with `production.md`'s counts. |
| Production through the operator door's test job and test company | Part H was read-only this time: counts and timestamps. | A door `test-job` and `test-company` run as on 2026-12-03. |
| The paid simulation path | It starts paid World Labs and GPU work (up to $40); the owner's OK was not given. | An owner-approved run on the internal test job, with `door status` read before and after. |
| The model's own reading of a job and its name check | The harness's job brief and name check are scripted, so the matrix's titles and question words are the harness's ("How heavy is the single?", "How heavy are the edges?"). Whether the model takes map coordinates out of a site's reply (S-42) or a `u/` handle (S-44) is not known. | A small owner-approved run of the real model on the internal test job, read for its words and for those two. |
| Time past the harness's clock | The harness moves `Date.now()` for one request (`X-QA-At-Ms`); the emulators keep the real clock, so a server timestamp the emulator writes is real time, and the schedulers stay off (each sweep was called on its day). A sweep a real scheduler would run between two of the lane's days was not run between them. | A staging run with the schedulers on over a real week. |
| Real mail delivery | The outbox never reaches a mail provider. Each email's HTML and text were rendered in Chromium and their links opened on the harness (lane L), not in Gmail, Outlook or Apple Mail, and nothing was measured for spam placement. | A send to Blueprint's own test inboxes in each client, through the real provider. |
| Firestore read and write counts per page | Not measured: the emulator does not bill and the harness does not count. | Firestore usage metrics in production over a day of traffic. |
| The host side of a withdrawal | Pipeline PR #3774 is still open. | Once it deploys, withdraw the internal test job and read the host's receipt through the door. |
| Outside deployment companies | None can see jobs yet (`companies_that_may_see_jobs` 1). | The first approved outside company. |
| Jobs in other languages | Left for later by the owner (2026-11-30). The PDF's handling of non-Latin text is in S-46. | When the owner takes languages up. |
