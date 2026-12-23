Connect an account in Settings > Library > Connectors. Your list arrives as notes, in the first category of each kind in Settings > Library > Categories, and for some services your changes go back.

| Service | Comes in | Goes back | Details |
| --- | --- | --- | --- |
| <img src="https://raw.githubusercontent.com/venvk/obsidian-library-plugin/main/assets/connectors/anilist.svg" width="18" height="18" alt=""> AniList | Anime and manga lists, with progress and scores | Progress, status, and score, with the Push command | [[Anime and manga sync|Anime-sync]] |
| <img src="https://raw.githubusercontent.com/venvk/obsidian-library-plugin/main/assets/connectors/myanimelist.svg" width="18" height="18" alt=""> MyAnimeList | Anime and manga lists, with progress and scores | Progress, status, and score, when you save a note | [[Anime and manga sync|Anime-sync]] |
| <img src="https://raw.githubusercontent.com/venvk/obsidian-library-plugin/main/assets/connectors/kitsu.svg" width="18" height="18" alt=""> Kitsu | Anime list, with progress and ratings | Progress, status, and rating, when you save a note | [[Anime and manga sync|Anime-sync]] |
| <img src="https://raw.githubusercontent.com/venvk/obsidian-library-plugin/main/assets/connectors/imdb.svg" width="18" height="18" alt=""> IMDb | Ratings, episode ratings, and watchlist | Your scores, episode scores, and titles you haven't started, to the watchlist | [[IMDb and Netflix|IMDb-and-Netflix]] |
| <img src="https://raw.githubusercontent.com/venvk/obsidian-library-plugin/main/assets/connectors/netflix.svg" width="18" height="18" alt=""> Netflix | Viewing history and thumbs | Your score, as a thumb | [[IMDb and Netflix|IMDb-and-Netflix]] |
| <img src="https://raw.githubusercontent.com/venvk/obsidian-library-plugin/main/assets/connectors/youtube.svg" width="18" height="18" alt=""> YouTube | Watch history, with the share of each video you watched, your likes, and your subscriptions | Likes, dislikes, and subscriptions, when you press them in a note | [[YouTube]] |
| <img src="https://raw.githubusercontent.com/venvk/obsidian-library-plugin/main/assets/connectors/trakt.svg" width="18" height="18" alt=""> Trakt | Watch history, ratings, episode ratings, and watchlist | Your scores, ticked episodes, finished movies, and titles you haven't started, to the watchlist | [[Trakt]] |
| <img src="https://raw.githubusercontent.com/venvk/obsidian-library-plugin/main/assets/connectors/playstation.svg" width="18" height="18" alt=""> PlayStation | Games you played, playtime, last played, trophies | Nothing | [[Game libraries|Game-libraries]] |
| <img src="https://raw.githubusercontent.com/venvk/obsidian-library-plugin/main/assets/connectors/steam.svg" width="18" height="18" alt=""> Steam | Your library, playtime, last played, achievements | Nothing | [[Game libraries|Game-libraries]] |
| <img src="https://raw.githubusercontent.com/venvk/obsidian-library-plugin/main/assets/connectors/nintendo.svg" width="18" height="18" alt=""> Nintendo Switch | Games you played and playtime | Nothing | [[Game libraries|Game-libraries]] |
| <img src="https://raw.githubusercontent.com/venvk/obsidian-library-plugin/main/assets/connectors/epic.svg" width="18" height="18" alt=""> Epic Games | Your library and store links | Nothing | [[Game libraries|Game-libraries]] |
| <img src="https://raw.githubusercontent.com/venvk/obsidian-library-plugin/main/assets/connectors/ea.svg" width="18" height="18" alt=""> EA App | Games you own, playtime from local sessions | Nothing | [[Game libraries|Game-libraries]] |
| <img src="https://raw.githubusercontent.com/venvk/obsidian-library-plugin/main/assets/connectors/boardgamegeek.svg" width="18" height="18" alt=""> BoardGameGeek | Your collection: owned, rated, wished-for and played games, with your score and number of plays | Nothing | [[Frontmatter reference|Frontmatter-reference]] |
| <img src="https://raw.githubusercontent.com/venvk/obsidian-library-plugin/main/assets/connectors/soundcloud.svg" width="18" height="18" alt=""> SoundCloud | Albums, playlists and tracks you liked; a track on a liked album gets no note of its own. They arrive complete, without progress | Nothing | Once connected, you can also run the import by hand on mobile. |
| <img src="https://raw.githubusercontent.com/venvk/obsidian-library-plugin/main/assets/connectors/claude.svg" width="18" height="18" alt=""> Claude Academy, <img src="https://raw.githubusercontent.com/venvk/obsidian-library-plugin/main/assets/connectors/google.svg" width="18" height="18" alt=""> Google for Education, <img src="https://raw.githubusercontent.com/venvk/obsidian-library-plugin/main/assets/connectors/openai.svg" width="18" height="18" alt=""> OpenAI Academy | Your badges and certificates | Nothing | [[Certificates]] |

Every service connects in Obsidian on desktop. No account needs a key or a developer app of your own.

## Connect

Press Connect next to the service. On desktop, a sign-in window opens inside Obsidian with the service's own page; sign in there as you would in a browser. The window closes by itself once you are in, and the first import starts right away.

- Sign in to every service in Obsidian on desktop. On mobile, a service you have not connected says so instead of showing Connect. The daily imports run on desktop, and the notes they add reach your phone when your vault syncs.
- Nintendo asks first, because its requests pass through a third-party signing service; see [[Game libraries|Game-libraries#nintendo-switch]].

## When it syncs

- Imports run on desktop once a day per service, while a Library tab is open: Library checks when you open the tab and then every hour. With no Library tab open, nothing is imported. They also run right after you connect.
- Connect a second account of the same service with the add-account button next to it. Lists and scores come in from every account; changes from your notes go back to the first one.
- Run one now with the command palette: `Import from AniList`, `Import from MyAnimeList`, `Import from Kitsu`, `Import from Trakt`, `Import Steam library`, `Import PlayStation games and trophies`, `Import Nintendo games`, `Import Epic Games library`, or `Import EA App library`. IMDb, Netflix, and YouTube have no command; they import when you connect, once a day, and when you press Update at the top of the Library tab.
- MyAnimeList, Kitsu, IMDb, Netflix, and Trakt get your changes a moment after you edit a note. IMDb and Netflix only on desktop. AniList gets them when you run `Push current note to AniList`.
- One import runs at a time, so two services never make the same note twice. Pressing Update while one runs says so. YouTube's older history comes in apart from the imports, so it never holds them up. A title on several services ends up in one note.

## What an import changes

- Anime and manga: progress only moves forward, and a score fills `My Rating` only while it is empty. A note you edited since the last sync keeps your progress and score.
- IMDb, Netflix, and Trakt: a score fills `My Rating` only while it is empty. The one exception: when you change a score on IMDb or Trakt, the note follows, as long as it still has the score it got from there before.
- No import writes [[diary|Progress-and-statistics#diary]] lines.
- Games: playtime, last played, trophies, and achievements follow the platform, and so does `Progress`, the share of trophies or achievements you have. `Complete`, once on, stays on.
- An import never deletes a note. A title it finds no note for gets a new one.

## Deleting a note

When you delete a library note, Library asks whether to remove the title from the services that have it: AniList, MyAnimeList, Kitsu, Trakt, IMDb, and Netflix. Turn off any service you want to keep it on, then press Remove; closing the window keeps everything. A service is left out when another note still holds the title. Settings > Library > General > Offer to remove deleted notes from sites turns the question off.

Removing takes away the entry, its score, its progress, and its history. Netflix keeps the thumb, so Library hides the viewing history there (on desktop) and skips the title on later imports.

## Where sign-ins are kept

- Tokens, and the Steam account id, are in the plugin's settings file, `.obsidian/plugins/library/data.json` in your vault. If you sync or share your `.obsidian` folder, they go with it.
- The sign-in window keeps its own session, cookies included, in Obsidian's storage on that computer, outside your vault. IMDb, Netflix, YouTube, and Steam are read through that session, PlayStation renews its sign-in through it, and the next Connect may skip the sign-in form.
- Library never asks for your password and never stores it.

## Disconnect

Disconnect, next to the service, removes its token, or for IMDb, Netflix, and YouTube the connection, from the settings and stops its imports and pushes. Notes stay as they are.

The service's own session in the sign-in window stays until it expires. To end it as well, sign out of your other devices or sessions on the service's account page, or change your password there.
