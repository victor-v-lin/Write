# Write

A quiet, fast place for your notes. By vLin Labs.

Live: https://victor-v-lin.github.io/Write/

Plain HTML, CSS and JavaScript with no build step. Notes save on the device first, then sync through Firebase when signed in.

## Connect Firebase

1. The config for project `vlin-630d0` is already in `firebaseConfig` in `index.html`.
2. Authentication > Sign-in method: turn on Google and Email/Password.
3. Authentication > Settings > Authorized domains: add `victor-v-lin.github.io`.
4. Firestore Database: create it if needed, then add the `match /apps/write/...` block from `firestore.rules` to the existing rules. Publishing replaces the whole rule set, so keep the rules other apps rely on.

After changing files, raise the cache name in `sw.js` (for example, `write-v7` to `write-v8`) and `VERSION` in `index.html`.

© 2026 vLin Labs. All rights reserved.
