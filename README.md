# Write

A quiet, fast place for your notes. By vLin Labs.

Live: https://victor-v-lin.github.io/Write/

Plain HTML, CSS and JavaScript with no build step. Notes save on the device first, then sync through Firebase when signed in.

## Privacy

Notes are end-to-end encrypted. Each account has one random AES-256 key, made on the person's device. It is stored in `apps/write/users/{uid}/vault/key`, locked with their recovery code, which never leaves their devices. Each document in `items` holds only `v`, `kid` (which key), `e` (the locked note), `u` and `s` (when it changed), or `gone` for a deleted note.

- Nobody can reset a recovery code. Do not add anything that sends the code, the key or a note's text anywhere.
- Notes from before the lock are locked the next time their owner opens Write and saves a code.
- Keep `privacy.html` true whenever the app changes, and update its date.

## Connect Firebase

1. The config for project `vlin-630d0` is already in `firebaseConfig` in `index.html`.
2. Authentication > Sign-in method: turn on Google and Email/Password.
3. Authentication > Settings > Authorized domains: add `victor-v-lin.github.io`.
4. Firestore Database: create it if needed, then add the `match /apps/write/...` block from `firestore.rules` to the existing rules. Publishing replaces the whole rule set, so keep the rules other apps rely on.

After changing files, raise the cache name in `sw.js` (for example, `write-v8` to `write-v9`) and `VERSION` in `index.html`.

© 2026 vLin Labs. All rights reserved.
