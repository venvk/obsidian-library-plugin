Connect an account in Settings > Library > Connectors. Your list arrives as notes, in the first category of each kind in Settings > Library > Categories, and for some services your changes go back.

| Service | Comes in | Goes back | Details |
| --- | --- | --- | --- |
| AniList | Anime and manga lists, with progress and scores | Progress, status, and score, with the Push command | [[Anime and manga sync|Anime-sync]] |
| MyAnimeList | Anime and manga lists, with progress and scores | Progress, status, and score, when you save a note | [[Anime and manga sync|Anime-sync]] |
| Kitsu | Anime list, with progress and ratings | Progress, status, and rating, when you save a note | [[Anime and manga sync|Anime-sync]] |
| IMDb | Ratings, episode ratings, and watchlist | Your scores, episode scores, and titles you haven't started, to the watchlist | [[IMDb and Netflix|IMDb-and-Netflix]] |
| Netflix | Viewing history and thumbs | Your score, as a thumb | [[IMDb and Netflix|IMDb-and-Netflix]] |
| YouTube | Watch history, with the share of each video you watched, your likes, and your subscriptions | Likes, dislikes, and subscriptions, when you press them in a note | [[YouTube]] |
| Trakt | Watch history, ratings, episode ratings, and watchlist | Your scores, ticked episodes, finished movies, and titles you haven't started, to the watchlist | [[Trakt]] |
| PlayStation | Games you played, playtime, last played, trophies | Nothing | [[Game libraries|Game-libraries]] |
| Steam | Your library, playtime, last played, achievements | Nothing | [[Game libraries|Game-libraries]] |
| Nintendo Switch | Games you played and playtime | Nothing | [[Game libraries|Game-libraries]] |
| Epic Games | Your library and store links | Nothing | [[Game libraries|Game-libraries]] |
| EA App | Games you own, playtime from local sessions | Nothing | [[Game libraries|Game-libraries]] |
| BoardGameGeek | Your collection: owned, rated, wished-for and played games, with your score and number of plays | Nothing | [[Frontmatter reference|Frontmatter-reference]] |
| SoundCloud | Albums, playlists and tracks you liked; a track on a liked album gets no note of its own. They arrive complete, without progress | Nothing | The likes are public, so once connected on desktop the import runs on mobile too. |
| Claude Academy, Google for Education, OpenAI Academy | Your badges and certificates | Nothing | [[Certificates]] |

No account needs a key or a developer app of your own.

## Connect

Press Connect next to the service. On desktop, a sign-in window opens inside Obsidian with the service's own page; sign in there as you would in a browser. The window closes by itself once you are in, and the first import starts right away.

- On mobile, AniList and MyAnimeList open your browser and ask you to paste back the address it lands on, and Kitsu asks for your email or username and password. Kitsu gets them directly; Library keeps only the sign-in token Kitsu returns.
- Trakt shows a code to enter on trakt.tv, so it connects on mobile too.
- PlayStation, Nintendo, and Epic Games open your browser on mobile too. Copy what the page shows (on Nintendo, the link under the red button) and paste it into Library. The import starts right away; the daily one runs on desktop, so two devices never add the same game twice.
- What PlayStation shows is your signed-in session: paste it only into Library, which uses it once and does not keep it.
- Steam on mobile asks for your account name, password, and Steam Guard code, or for an approval in the Steam app. It needs Obsidian 1.11.4 or newer. Inventories show on desktop only.
- IMDb, Netflix, YouTube, EA App, and BoardGameGeek connect only in Obsidian on desktop, and their imports run there.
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
- On mobile, the Steam sign-in stays in Obsidian's secret storage on that device, not in your vault. Disconnect there also asks Steam to end it.
- Your password is never stored. Only the mobile forms of Kitsu and Steam handle one, and it goes straight to that service, for Steam encrypted with Steam's own key.

## Disconnect

Disconnect, next to the service, removes its token, or for IMDb, Netflix, and YouTube the connection, from the settings and stops its imports and pushes. Notes stay as they are.

The service's own session in the sign-in window stays until it expires. To end it as well, sign out of your other devices or sessions on the service's account page, or change your password there.
