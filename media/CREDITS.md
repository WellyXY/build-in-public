# Whose music, sounds and letters these are

The videos this plugin makes use the files in this folder. They are not covered by the MIT license of the code. Each has its own, and every one of them allows sharing the file here and using it commercially.

## Music

Each file is 50 seconds cut out of the track and saved as AAC. Nothing else was changed.

| Track | By | License | From |
|---|---|---|---|
| Enthusiast | Tours | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) | https://freemusicarchive.org/music/Tours/Enthusiast/Tours_-_Enthusiast/ |
| Start the Day | Lee Rosevere | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | https://archive.org/details/leerosevere_musicforpodcasts_5 |
| there was a time | Scott Buckley | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | https://archive.org/details/sb_therewasatime |
| race the sun | Scott Buckley | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | https://archive.org/details/sb_racethesun |
| Night Owl | Broke For Free | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) | https://freemusicarchive.org/music/Broke_For_Free/Directionless_EP/Broke_For_Free_-_Directionless_EP_-_01_Night_Owl/ |
| Day Bird | Broke For Free | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) | https://freemusicarchive.org/music/Broke_For_Free/Directionless_EP/Broke_For_Free_-_Directionless_EP_-_03_Day_Bird/ |

These licenses ask you to name the maker wherever you use the music. The plugin does that for you: it adds a line such as "Music: Enthusiast by Tours, CC BY 3.0" to your post, and the full credit to the end of the video. Leave the line in when you post the video. The makers do not endorse this plugin or your post.

## Sounds

The small sounds in `sound/` are made from [Interface Sounds](https://kenney.nl/assets/interface-sounds) by Kenney, [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

## Letters

`Inter.ttf` is [Inter](https://github.com/rsms/inter), under the SIL Open Font License 1.1, see [Inter-OFL.txt](Inter-OFL.txt).

## Adding a track

Put the file in `music/` and add a line to `music/catalog.json`: the length of a bar in seconds, after how many bars the music opens up, and its license, maker and source. Add it to the table above as well. Only CC BY 3.0, CC BY 4.0 and CC0 1.0 are used, and never a track without a maker or a source.
