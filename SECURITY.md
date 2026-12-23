# Security policy

## Report a vulnerability

Report it privately through [GitHub's report form](https://github.com/venvk/obsidian-library-plugin/security/advisories/new), not in a public issue or discussion. Include the Library and Obsidian versions, your platform, what an attacker needs, and the steps or a note that shows the problem. Remove your own keys and tokens from anything you paste.

The report stays private between you and the maintainer until a fix is out. The answer comes in the report's thread, and you are credited in the published advisory unless you'd rather not be.

## Supported versions

Only the latest release gets fixes. Obsidian offers it as an update in Settings > Community plugins; there are no separate security releases for older versions.

## What Library keeps, and where

- API keys, the sign-in tokens of AniList, MyAnimeList, Kitsu, Trakt, PlayStation, Nintendo, Epic Games, and EA App, and your Steam and SoundCloud account ids are in the plugin's settings file, `.obsidian/plugins/library/data.json` in your vault, like any plugin's settings. Each goes only to its own service.
- Your Steam achievements and inventory are kept in the plugin's `cache` folder next to that file. Disconnecting Steam deletes them.
- On desktop, the sign-in window keeps the services' sessions, cookies included, in Obsidian's own storage on that computer, outside the vault. IMDb, Netflix, YouTube, Steam, BoardGameGeek, Claude Academy, Google for Education, and OpenAI Academy are read through that session. Accounts connect on desktop only.
- Library never asks for a password. Sign-ins happen on the services' own pages.
- Nintendo requests pass through a third-party signing service, [nxapi-znca-api](https://github.com/samuelthomas2774/nxapi-znca-api), which sees the Nintendo Account token and the Nintendo Switch app's data. Library asks before connecting Nintendo.
- There is no telemetry and no self-update. The wiki lists [every host Library contacts](https://github.com/venvk/obsidian-library-plugin/wiki/Network-and-privacy) and what it sends.

## Worth reporting

- A key, token, account id, or sign-in session reaching anyone but its own service: sent to another host, written into a note, or shown unredacted in the console or an error.
- A note's frontmatter, a template, or a source's or account's answer making Library open a `javascript:` or other non-web link, load a script, or run code.
- A page in the sign-in window, or a page Library reads through it, getting at Obsidian, your vault, or another site's session.
- A request to a host the wiki's table doesn't list, or more data going to a listed host, including the Nintendo signing service, than the table says.
- A hand-edited settings file or note making Library create, move, or delete files outside the vault or outside the folders it manages.

## Not in scope

- Someone who can already read or edit your vault or `.obsidian` folder reading `data.json`. Keep your vault, and any sync or backup of it, private.
- Weaknesses in the services themselves (AniList, MyAnimeList, Kitsu, IMDb, Netflix, Google, Trakt, Sony, Valve, Nintendo, Epic Games, EA, SoundCloud, OpenAI, the signing service, or the metadata sources). Report those to the service.
- Problems in Obsidian itself. Report those to Obsidian.
