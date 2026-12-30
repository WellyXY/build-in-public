# Changelog

## 0.1.3

- Drafts begin with what went wrong, in short sentences, as you would tell a friend. One that sounds like an advert is written again, twice at most; if it still does, it stays and the draft says so. Drafts are now written and corrected by Opus, which uses more of your Claude plan.
- More posts get a video. The plugin now finds the screenshots of your own public GitHub project when the task names its market page first, those attached to an early comment, and narrow ones of a side panel.
- Screenshots with example data are used when their page or the task says that the data is made up. The video then says “example data”. Before, they were left out.
- A “before” picture of an empty list is no longer thrown away.
- The camera of a video keeps one part of the screenshot in view and comes nearer. Before, it went there from the whole page and ran over words on the way, and the last check then turned the video down.
- A video about a small thing is corrected once when words in it are cut off, or when what it shows does not match the post. Before, there was only a picture.
- When no video could be made, the draft and the list say so first, with the reason and **Try the video again**.
- A post names the product by the first heading of its public page, never “the market page”.
- To say what a product is, the plugin reads the front page (README) of your own public GitHub project and sends it to Claude, when the task or an earlier task of the same product names that project.
- A product that people can get for the first time always counts as big enough for a post.

## 0.1.2

- Leave out what must not go to Claude: tasks with certain words in them, tasks of a bot, or single tasks. It is checked on your computer, before a task is queued and again before every question to Claude and before X is opened. Drafts and tasks from earlier versions are checked too.
- **Updating from 0.1.1:** if something must not go to Claude, make your list before you update. The README says how, under “Updating from 0.1.1”.
- **Don't write this** beside every task that waits, with **Undo**. What is left out is listed with the reason, and nothing is deleted.
- If the list of what to leave out can't be read, nothing is written and the page says why.
- Hours it may work, such as 09:30-23:30. Outside them nothing goes to Claude and no video is made.
- The page says what is read and sent before you turn the plugin on.
- Music: a file with no sound in it no longer stops the video, and a playlist no longer plays other files.
- The README has the step to add the community catalog.

## 0.1.1

- The music and the small sounds that came with the plugin are gone, because Orca's plugin directory takes no audio files. Videos are now silent.
- New setting: name a music file of your own, and it plays under the videos made from then on.
- One video is made for a post instead of three with different music. Drafts from 0.1.0 keep their videos and the music you picked.
- The letters of the videos come as a WOFF2 file. They look the same.

## 0.1.0

First public version.

- Drafts a post for X when a big task is finished or a watched GitHub project has a new release.
- The name your notes give the product stands in the post. A draft that leaves it out says so.
- Two checks for private things before a draft can be opened in X.
- Settings for the language, words that must not appear, names that may appear, and projects to watch.
- Starts turned off.
- Shares its drafts with Task Cards, so both can be installed without writing anything twice.
- A short video from screenshots of your product when there are fitting ones, otherwise a picture or only the words with the reason. At most 2 videos a day.
- The video plays in the draft, with three kinds of music to pick from. The maker of the music is named in the post.
- Make a video for an older draft, make another one, or use your own MP4.
- Private things in screenshots are covered, and scenes that are alike become one.
- A first reply that is kept and checked together with the post.
- Your product's account, `@orca_build` and `#BuildInPublic` on the last line of each post.
