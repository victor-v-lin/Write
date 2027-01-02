# Write

A quiet, fast place for your notes. By vLin Labs.

Live: https://victor-v-lin.github.io/Write/

Plain HTML, CSS and JavaScript with no build step. Notes save on the device first, then sync through Firebase when signed in.

## Privacy

Personal content is encrypted on the person's device before it is stored (`lock.js`, the same file in every vLin Labs app). Signing in opens it, because the key is kept in the account, so never say that vLin Labs can't read it. A few people kept their own recovery code from January 2, 2027; for them that is true until they turn it off.

- Never log a key, a code or anything a person wrote.
- Keep `privacy.html` true: change it, and its date, whenever the app changes what it stores or shares.

## Connect Firebase

1. The config for project `vlin-630d0` is already in `firebaseConfig` in `index.html`.
2. Authentication > Sign-in method: turn on Google and Email/Password.
3. Authentication > Settings > Authorized domains: add `victor-v-lin.github.io`.
4. Firestore Database: create it if needed, then add the `match /apps/write/...` block from `firestore.rules` to the existing rules. Publishing replaces the whole rule set, so keep the rules other apps rely on.

After changing files, raise the cache name in `sw.js` (for example, `write-v8` to `write-v9`) and `VERSION` in `index.html`.

© 2026 vLin Labs. All rights reserved.
