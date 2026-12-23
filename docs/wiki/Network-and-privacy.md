Your library is plain notes in your vault and opens offline. There is no telemetry and no self-update.

## When Library goes online

- When you search, refresh, sync, or share.
- When you open a library note, at most once in 5 minutes per note.
- While a Library tab is open: imports from connected accounts (once a day per service, on desktop), air dates, missing covers, and new details for existing notes. With no Library tab open, nothing runs in the background.

Each API key is sent only to its own service. Sign-ins happen on the service's own page, so Library only stores the token; Kitsu on mobile is the exception and gets your password directly.

Nintendo accepts requests only from its own app, so they pass through a third-party signing service, [nxapi-znca-api](https://github.com/samuelthomas2774/nxapi-znca-api). Library asks before you sign in.

## Every host

| Hosts | Use | Data sent |
| --- | --- | --- |
| `www.omdbapi.com`, `m.media-amazon.com` | Movie search with a key, posters | Title or IMDb id, key |
| `v3-cinemeta.strem.io`, `images.metahub.space`, `episodes.metahub.space` | Movies, series, stills, air dates | Title or IMDb id, genre |
| `v3.sg.media-imdb.com`, `m.media-amazon.com` | Movie and series search and posters, with IMDb connected | Title |
| `api.themoviedb.org`, `image.tmdb.org` | Movie and series details, with a key | IMDb id, key |
| `www.wikidata.org`, `en.wikipedia.org`, `commons.wikimedia.org`, `upload.wikimedia.org` | Search, Rotten Tomatoes, trailers, covers, matching Netflix titles, awards of albums, titles and people, photos on a person's canvas | Search text, ids, Netflix ids, album title and artist |
| `<your language>.wikipedia.org` | A title's description in the language Obsidian is set to | The article's title |
| `openlibrary.org`, `covers.openlibrary.org` | Books, chapters, covers | Title, author, ISBN, genres |
| `api.tcgdex.net`, `assets.tcgdex.net`, `api.scryfall.com`, `cards.scryfall.io`, `db.ygoprodeck.com`, `images.ygoprodeck.com` | Collection: Pokémon, Magic and Yu-Gi-Oh! cards, their sets and prices, no key | Card name, set |
| `api.numista.com`, `en.numista.com` | Collection: coins, banknotes and tokens, with your Numista key | Search text, Numista ID, key |
| `www.credly.com`, `images.credly.com` | Certificates: a Credly badge's Open Badges record and picture | The badge's ID |
| `api.accredible.com` | Certificates: an OpenAI Academy or other Accredible (`credential.net`) certificate's public record and picture; the OpenAI Academy connector reads your My certificates page with your own session (`academy.openai.com`) | The certificate's ID; your OpenAI Academy session |
| `academy.claude.com`, `claude.ai` | Certificates: a Claude Academy badge checked by its code; the Claude Academy connector signs in on the academy's page and reads your badges in a hidden window | The badge's code; sign-in |
| `edu.exceedlms.com` and other `*.exceedlms.com` | Certificates: a Google for Education (Gemini Academy) or other Exceed LMS award page, read and photographed for its picture; the Google for Education connector signs in with Google and reads your Credentials list in a hidden window | The award's link; sign-in |
| `verify.skilljar.com`, `cc.sj-cdn.net` | Certificates: an Anthropic Academy certificate's page and picture | The certificate's link |
| The certificate page you paste | Certificates: its Open Badge or share tags | The link |
| `api.audible.com`, `itunes.apple.com`, `books.apple.com`, `is1-ssl.mzstatic.com` to `is5-ssl.mzstatic.com`, `librivox.org`, `archive.org` | Audiobook search, length, covers, chapters | Title and author |
| `www.googleapis.com`, `books.google.com` | Book search with a key, covers | Title, key |
| `api.rawg.io`, `media.rawg.io` | Games, with a key | Title or id, genre, key |
| `api.geekdo.com`, `boardgamegeek.com`, `cf.geekdo-images.com` | Board games, BoardGameGeek import | BGG id; sign-in and collection on import |
| `store.steampowered.com`, `steamcommunity.com`, `api.steampowered.com`, `cdn.cloudflare.steamstatic.com`, `video.akamai.steamstatic.com`, `shared.akamai.steamstatic.com`, `shared.fastly.steamstatic.com`, `community.fastly.steamstatic.com` | Games, trailers, Steam import, achievements, inventory | Title or app id; sign-in, library and achievements on import |
| `api.graphql.imdb.com` | The current IMDb score of every film and series, no key | IMDb ID |
| `www.imdb.com`, `api.graphql.imdb.com` | IMDb connector | Sign-in; ratings and watchlist are read, scores and new titles are sent, removals of deleted notes |
| `www.netflix.com` | Netflix connector | Sign-in; viewing activity and thumbs are read, scores are sent as thumbs; unticked or deleted titles are hidden from the history, unstarted series go to My List |
| `accounts.google.com`, `www.youtube.com` | YouTube connector | Sign-in; the watch history is read (the last 7 days, then one older month a day) with each video's length and watched share; per video, its description, publish date, your like and whether you're subscribed; the like and subscribe buttons in a note send them back |
| `returnyoutubedislikeapi.com` | YouTube connector: like and estimated dislike counts, as YouTube shows no dislikes | Video id |
| `eth.blockscout.com`, `optimism.blockscout.com`, `base.blockscout.com`, `arbitrum.blockscout.com`, `polygon.blockscout.com`, `gnosis.blockscout.com`, `celo.blockscout.com`, `zksync.blockscout.com`, `scroll.blockscout.com`, `explorer.inkonchain.com`, `soneium.blockscout.com`, `unichain.blockscout.com`, `explorer.mode.network`, `arbitrum-nova.blockscout.com`, `shapescan.xyz`, `robinhoodchain.blockscout.com`, `tonapi.io`, `api-mainnet.magiceden.dev`, `api.nearblocks.io`, `api.fastnear.com`, `rpc.mainnet.near.org` | NFT connector | Your wallet addresses |
| `api.etherscan.io`, `bsc-dataseed.binance.org`, `rpc.mainnet.taiko.xyz` | NFT connector on BNB Chain, Polygon and Taiko, with an Etherscan key | Wallet address, key; token contract and id |
| `api.opensea.io` | NFT collection links (site, socials); with an API key also the creator's profile, covers and token pictures | Contract address and token id; key if set |
| `ethereum-rpc.publicnode.com`, `mainnet.optimism.io`, `mainnet.base.org`, `arb1.arbitrum.io`, `polygon-bor-rpc.publicnode.com`, `rpc.gnosischain.com`, `rpc.mainnet.chain.robinhood.com` | NFT pictures the explorer lacks | Token contract and id |
| `bscscan.com`, `polygonscan.com`, `taikoscan.io` token and address pages, `cdn*.assetquay.com` | Explorer's cached NFT picture, who created a contract | Token contract and id |
| `bnb.nftscan.com` token pages and the image hosts they show (`i.seadn.io`, `cdn-2.galxe.com`) | BNB NFT pictures whose own servers are gone | Token contract and id |
| `api.routescan.io`, `api.avax.network`, `rpc.blast.io`, `rpc.mantle.xyz`, `mainnet.boba.network`, `rpc.hemi.network`, `rpc.chiliz.com` | NFT connector on Avalanche, Blast, Mantle, Boba, Hemi and Chiliz | Wallet address; token contract and id |
| `api.tzkt.io` | NFT connector on Tezos | Wallet address |
| `ipfs2.seadn.io`, `ipfs.filebase.io`, `cloudflare-ipfs.com`, `gateway.pinata.cloud`, `ipfs.io`, `dweb.link`, `arweave.net`, and the hosts a token's metadata names | NFT images and metadata | Token id or file path |
| `tonviewer.com`, `solscan.io`, `bscscan.com`, `taikoscan.io`, `nearblocks.io`, `tzkt.io`, `www.audible.com`, `snowtrace.io`, `blastexplorer.io`, `mantlescan.xyz`, `bobascan.com`, `explorer.hemi.xyz`, `chiliscan.com` | Links in NFT notes, opened only when you click them | Nothing until you click |
| `api.trakt.tv`, `auth.trakt.tv` | Trakt connector | Sign-in code; history, ratings and watchlist are read, scores, watched and unwatched episodes, watchlist titles and removals of deleted notes are sent |
| `id.twitch.tv`, `api.igdb.com` | Game trailers, with Twitch keys | Twitch id and secret, game |
| `api.deezer.com`, `cdn-images.dzcdn.net` | Music search, covers, tracks, similar albums | Album or artist |
| `soundcloud.com`, `secure.soundcloud.com`, `api-v2.soundcloud.com`, `i1.sndcdn.com` | SoundCloud likes and covers | Your account's id, album or track id; sign-in on SoundCloud's own page |
| `graphql.anilist.co`, `anilist.co`, `s4.anilist.co`, streaming services' image hosts | Anime, manga, air dates, sync | Title or ids; token, progress, status, score |
| `myanimelist.net`, `api.myanimelist.net`, `api-cdn.myanimelist.net` | Anime and manga search, sign-in, import, sync | Search text; token, progress, status, score |
| `api.bgm.tv`, `bgm.tv`, `lain.bgm.tv` | Anime, manga and games from Bangumi, for a Chinese or Japanese search or interface | Search text or id |
| `kitsu.io`, `kitsu.app` | Anime search, sign-in, import, sync | Search text; token, progress, status, score |
| `www.playstation.com`, `io.playstation.com`, `ca.account.sony.com`, `my.account.sony.com`, `m.np.playstation.com`, `web.np.playstation.com`, `image.api.playstation.com`, `psnobj.prod.dl.playstation.net` | PlayStation sign-in, games, trophies, covers | Token |
| `accounts.nintendo.com`, `api.accounts.nintendo.com`, `api-lp1.znc.srv.nintendo.net`, `atum-img-lp1.cdn.nintendo.net` | Nintendo sign-in, play activity, covers | Session token |
| `www.epicgames.com`, `account-public-service-prod03.ol.epicgames.com`, `library-service.live.use1a.on.epicgames.com`, `catalog-public-service-prod06.ol.epicgames.com`, `store.epicgames.com` | Epic Games sign-in and library import | Token |
| `accounts.ea.com`, `www.ea.com`, `gateway.ea.com`, `service-aggregation-layer.juno.ea.com` | EA App sign-in and library import | Token |
| `nxapi-auth.fancy.org.uk`, `nxapi-znca-api.fancy.org.uk` | Signing service for Nintendo requests | Nintendo Account id token, account id, the app's requests and answers |
| `comicvine.gamespot.com` | Comic search, with a key | Title, key |
| `www.youtube.com`, `www.youtube-nocookie.com`, `i.ytimg.com`, `player.vimeo.com`, `www.dailymotion.com` | Trailers | Video id |
| `twitter.com`, `t.me`, `wa.me`, `www.reddit.com`, `www.facebook.com`, `www.linkedin.com`, `vk.com`, `bsky.app`, `www.pinterest.com` | Share buttons | Caption with title, score and link; the image stays local |

`specs.openid.net` only names the OpenID fields in the Steam sign-in request; nothing is sent to it.
