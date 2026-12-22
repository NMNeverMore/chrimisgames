# Christmas Games — Tournament Tracker

The tracker currently includes Human Benchmark prelims, League of Legends, Darktide, and Minecraft. The organizer pages are `index.html`, `league.html`, `darktide.html`, and `minecraft.html`; the read-only organizer-navigation Point Board is `points-editor.html`. The spectator pages are `scoreboard.html`, `league-scoreboard.html`, `darktide-scoreboard.html`, `minecraft-scoreboard.html`, and `points.html`.

The prelim category winners decide who wins the prelim; confirming that winner awards exactly one event point. League uses randomly drawn semifinal branches, a first/second-place final, and a third/fourth-place match. Semifinal winners and losers advance automatically. The searchable champion picker shows a player's banned champions in red and prevents selecting them; bans remain in effect across the League bracket. Darktide records the elimination order and marks the last survivor as the winner. Minecraft has the same 1v1 bracket format, a 30-minute timer for each match, a random numeric seed generator, and automatic winner/loser advancement. Final-match ties can share the lower placement; an unresolved semifinal remains open.

The Point Board adds each competitor's prelim point and game placement points, updating as results are decided. `points-editor.html` keeps organizer navigation; `points.html` keeps spectator navigation. Both pages are read-only.

## Try it locally

Open the folder in VS Code and use the Live Server extension, or run another static-file server from this folder. ES modules do not work reliably from a `file://` URL. Without Firebase configured, results are saved in the current browser only.

## Turn on shared live results

GitHub Pages serves static files; it cannot save shared score changes. Firebase Realtime Database provides live syncing without requiring competitor accounts.

1. Create a Firebase project at <https://console.firebase.google.com/>.
2. Add a Web App in Project settings and copy its configuration values into `firebase-config.js`.
3. Create a Realtime Database and copy its database URL into `databaseURL`.
4. For this no-sign-in event setup, set the Realtime Database rules to:

   ```json
   {
     "rules": {
       "tournament": {
         ".read": true,
         ".write": true
       }
     }
   }
   ```

   These rules are open: anyone who can reach the database can read or change results, even though the spectator page has no editing controls. Only use this if that tradeoff is acceptable. Lock the database rules or delete the Firebase project after the event. Firebase web configuration is public; it is not a password.

## Publish with GitHub Pages

1. Create a GitHub repository. For a public site on the free GitHub Pages plan, make the repository public.
2. Upload the files in this folder to the repository root and commit them to the `main` branch.
3. Open **Settings → Pages** in the repository.
4. Under **Build and deployment**, choose **Deploy from a branch**, select `main` and `/(root)`, then save.
5. After deployment, share the [spectator Point Board](https://nmnevermore.github.io/chrimisgames/points.html) for overall event standings, or the [Prelims results](https://nmnevermore.github.io/chrimisgames/scoreboard.html), [League of Legends results](https://nmnevermore.github.io/chrimisgames/league-scoreboard.html), [Darktide results](https://nmnevermore.github.io/chrimisgames/darktide-scoreboard.html), and [Minecraft results](https://nmnevermore.github.io/chrimisgames/minecraft-scoreboard.html). Organizer pages are [Prelims](https://nmnevermore.github.io/chrimisgames/), [League of Legends](https://nmnevermore.github.io/chrimisgames/league.html), [Darktide](https://nmnevermore.github.io/chrimisgames/darktide.html), [Minecraft](https://nmnevermore.github.io/chrimisgames/minecraft.html), and the [organizer Point Board](https://nmnevermore.github.io/chrimisgames/points-editor.html).

Making a repository private does not automatically make its Pages site private. To take the site offline, disable Pages in **Settings → Pages** or delete the repository, and separately lock or delete the Firebase database.
